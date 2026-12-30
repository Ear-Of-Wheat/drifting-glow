import { Texture } from 'pixi.js';

const textureCache = new Map<string, Promise<Texture | null>>();

/**
 * 基于 import.meta.env.BASE_URL 解析资源 URL，并转为绝对 URL，
 * 兼容 Vite dev、itch.io 子路径与移动端打包。
 */
export function assetUrl(path: string): string {
  const clean = path.replace(/^\.?\//, '');
  const base = import.meta.env.BASE_URL || './';
  const relativeWithBase = base.endsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
  if (typeof window !== 'undefined' && window.location?.href) {
    return new URL(relativeWithBase, window.location.href).href;
  }
  return relativeWithBase;
}

/**
 * 使用浏览器原生 HTMLImageElement 解码图片并转换为 PixiJS v8 Texture。
 * 绕过 PixiJS v8 Web Worker 内并发 createImageBitmap 触发的
 * InvalidStateError ("The source image could not be decoded") 问题。
 */
function loadTextureViaImage(path: string): Promise<Texture | null> {
  const url = assetUrl(path);
  const existing = textureCache.get(url);
  if (existing) return existing;

  const task = new Promise<Texture | null>(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const texture = Texture.from(img);
        resolve(texture);
      } catch (err) {
        console.error(`[AssetLoader] Failed to create Pixi Texture: ${url} (source: ${path})`, err);
        resolve(null);
      }
    };

    img.onerror = err => {
      console.error(`[AssetLoader] Failed to load image: ${url} (source: ${path})`, err);
      resolve(null);
    };

    img.src = url;
  });

  textureCache.set(url, task);
  return task;
}

/**
 * 批量预加载贴图资源，加载完成后返回 Map<path, Texture>。
 * 任何失败都会通过 console.error 输出具体 URL，绝不静默吞掉错误。
 */
export async function preloadTextures(paths: readonly string[]): Promise<Map<string, Texture>> {
  const uniquePaths = [...new Set(paths)];
  const result = new Map<string, Texture>();

  await Promise.all(
    uniquePaths.map(async path => {
      const tex = await loadTextureViaImage(path);
      if (tex) {
        result.set(path, tex);
      }
    }),
  );

  return result;
}
