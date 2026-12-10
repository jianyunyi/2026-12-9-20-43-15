import fs from 'node:fs';
import path from 'node:path';

const MINI_PROGRAM_ROOT = path.resolve(process.cwd(), 'miniprogram');

export interface MiniProgramFileEntry {
  path: string;
  size: number;
}

function collectFilesRecursive(dir: string, baseDir: string, acc: string[]): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, baseDir, acc);
    } else if (entry.isFile()) {
      acc.push(path.relative(baseDir, full).split(path.sep).join('/'));
    }
  }
}

export function listMiniProgramFiles(): MiniProgramFileEntry[] {
  const relPaths: string[] = [];
  collectFilesRecursive(MINI_PROGRAM_ROOT, MINI_PROGRAM_ROOT, relPaths);
  relPaths.sort();
  return relPaths.map((rel) => {
    const full = path.resolve(MINI_PROGRAM_ROOT, rel);
    const stat = fs.statSync(full);
    return { path: rel, size: stat.size };
  });
}

export function readMiniProgramFileSafe(relativePath: string): { path: string; content: string } {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..')) {
    throw new Error('Invalid file path');
  }

  const resolved = path.resolve(MINI_PROGRAM_ROOT, normalized);
  if (!resolved.startsWith(MINI_PROGRAM_ROOT + path.sep)) {
    throw new Error('Path outside miniprogram directory');
  }

  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error('File not found');
  }

  return {
    path: normalized,
    content: fs.readFileSync(resolved, 'utf8'),
  };
}

// Precomputed CRC32 table for standard PKZIP archive generation
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface MiniProgramExportOptions {
  serverOrigin?: string;
  appId?: string;
  projectName?: string;
}

export function buildMiniProgramZip(options?: MiniProgramExportOptions | string): Buffer {
  const opts: MiniProgramExportOptions =
    typeof options === 'string' ? { serverOrigin: options } : (options ?? {});

  const files = listMiniProgramFiles();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  let safeOrigin: string | null = null;
  if (opts.serverOrigin) {
    try {
      const parsed = new URL(opts.serverOrigin.trim());
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(parsed.host)
      ) {
        safeOrigin = parsed.origin;
      }
    } catch {
      safeOrigin = null;
    }
  }

  let safeAppId: string | null = null;
  if (opts.appId) {
    const trimmed = opts.appId.trim();
    if (trimmed === 'touristappid' || /^wx[a-zA-Z0-9]{16}$/.test(trimmed)) {
      safeAppId = trimmed;
    }
  }

  let safeProjectName: string | null = null;
  if (opts.projectName) {
    const cleaned = opts.projectName.trim().replace(/[<>:"/\\|?*\r\n]/g, '').slice(0, 40);
    if (cleaned.length > 0) {
      safeProjectName = cleaned;
    }
  }

  for (const file of files) {
    let rawContent = readMiniProgramFileSafe(file.path).content;
    if (file.path === 'app.js' && safeOrigin) {
      rawContent = rawContent.replace(
        "'https://your-shibei-radar-server.example.com'",
        JSON.stringify(safeOrigin)
      );
    } else if (file.path === 'project.config.json' && (safeAppId || safeProjectName)) {
      try {
        const cfg = JSON.parse(rawContent) as Record<string, unknown>;
        if (safeAppId) cfg.appid = safeAppId;
        if (safeProjectName) cfg.projectname = safeProjectName;
        rawContent = JSON.stringify(cfg, null, 2) + '\n';
      } catch {
        // Keep original file if JSON parse unexpectedly fails
      }
    } else if (file.path === 'config.js' && safeOrigin) {
      // 下载包里直接注入真实域名，避免用户拿到带占位符的包还要手改
      rawContent = rawContent
        .replace(/trial:\s*`https:\/\/\$\{PLACEHOLDER_HOST\}`/, `trial: '${safeOrigin}'`)
        .replace(/release:\s*`https:\/\/\$\{PLACEHOLDER_HOST\}`/, `release: '${safeOrigin}'`);
    } else if (file.path === 'DEPLOY_GUIDE.md') {
      rawContent = rawContent.replace(
        /__API_BASE_URL__/g,
        safeOrigin || 'https://your-shibei-radar-server.example.com'
      );
    }

    const nameBuf = Buffer.from(`shibei-radar-miniprogram/${file.path}`, 'utf8');
    const dataBuf = Buffer.from(rawContent, 'utf8');
    const checksum = crc32(dataBuf);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(0, 8); // store method
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, dataBuf);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

