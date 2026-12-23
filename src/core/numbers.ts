/** "12,300" */
export const count = (n: number): string => n.toLocaleString('ko-KR');

/** "0.8초". Never "0.0초". */
export const seconds = (ms: number): string => `${Math.max(0.1, ms / 1000).toFixed(1)}초`;
