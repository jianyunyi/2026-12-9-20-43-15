import { FreebieItem } from '../types/radar';

export function getDataOriginLabel(origin: FreebieItem['dataOrigin']): string {
  switch (origin) {
    case 'live':
      return '实时抓取';
    case 'fallback':
      return '离线样例';
    case 'sample':
    default:
      return '示例内容';
  }
}
