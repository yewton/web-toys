import { describe, it, expect, beforeEach } from 'vitest';
import { getArtStyle, setArtStyle } from '../settings';

// node 環境には localStorage が無いので最小限のインメモリ実装を差し込む。
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(k: string): string | null {
    return this.store.has(k) ? this.store.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.store.set(k, String(v));
  }
  removeItem(k: string): void {
    this.store.delete(k);
  }
}

const KEY = 'inflationClicker.artStyle';
let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as { localStorage?: unknown }).localStorage = storage;
});

describe('artStyle', () => {
  it('defaults to image when nothing is stored', () => {
    expect(getArtStyle()).toBe('image');
  });

  it('round-trips a choice', () => {
    setArtStyle('emoji');
    expect(storage.getItem(KEY)).toBe('emoji');
    expect(getArtStyle()).toBe('emoji');

    setArtStyle('image');
    expect(getArtStyle()).toBe('image');
  });

  it('falls back to image for an unrecognised stored value', () => {
    storage.setItem(KEY, 'ascii-art');
    expect(getArtStyle()).toBe('image');
  });

  it('survives localStorage being unavailable', () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
    };
    expect(getArtStyle()).toBe('image');
    expect(() => setArtStyle('emoji')).not.toThrow();
  });
});
