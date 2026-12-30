import { Capacitor } from '@capacitor/core';

/** 检测是否为触控主输入设备（手机 / 平板），不影响电脑键鼠端 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  } catch {
    return false;
  }
}

/** 检测是否运行在 Capacitor 原生壳（Android / iOS）内 */
export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
