import { joinPath } from './paths';
import type { FileSystem, FsEntry } from './types';

/** Folder = object of children, file = its text content. */
export type MemoryTree = { [name: string]: MemoryTree | string };

/**
 * In-memory FileSystem used when the app runs in a plain browser (`pnpm dev`)
 * and in tests. Paths look like `/demo/notes/a.md`.
 */
export function createMemoryFs(rootName: string, tree: MemoryTree): FileSystem {
  const rootPath = '/' + rootName;

  const lookup = (path: string): MemoryTree | string | undefined => {
    if (path === rootPath) return tree;
    if (!path.startsWith(rootPath + '/')) return undefined;
    let node: MemoryTree | string | undefined = tree;
    for (const part of path.slice(rootPath.length + 1).split('/')) {
      if (typeof node !== 'object') return undefined;
      node = node[part];
    }
    return node;
  };

  return {
    async pickFolder() {
      return rootPath;
    },
    // Browser demo only: plain prompts instead of OS dialogs.
    async pickFile() {
      return window.prompt('열 파일 경로', joinPath(rootPath, 'README.md'));
    },
    async pickSavePath(defaultName, defaultDir) {
      const name = window.prompt('저장할 파일 이름', defaultName);
      return name ? joinPath(defaultDir ?? rootPath, name) : null;
    },
    async readDir(path) {
      const node = lookup(path);
      if (typeof node !== 'object') throw new Error(`폴더가 아닙니다: ${path}`);
      return Object.entries(node).map(([name, child]): FsEntry => ({
        name,
        path: joinPath(path, name),
        isDirectory: typeof child === 'object',
      }));
    },
    async readTextFile(path) {
      const node = lookup(path);
      if (typeof node !== 'string') throw new Error(`파일이 아닙니다: ${path}`);
      return node;
    },
    async exists(path) {
      return lookup(path) !== undefined;
    },
    async isDirectory(path) {
      const node = lookup(path);
      if (node === undefined) throw new Error(`없는 경로입니다: ${path}`);
      return typeof node === 'object';
    },
    async readImage(path) {
      // Demo images are stored as data: URLs.
      const node = lookup(path);
      const base64 = typeof node === 'string' ? /^data:[^,]*;base64,(.*)$/.exec(node)?.[1] : undefined;
      if (base64 === undefined) throw new Error(`이미지가 아닙니다: ${path}`);
      return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    },
    async parentFolder(path) {
      const parent = path.replace(/\/[^/]*$/, '');
      return parent && parent !== path && lookup(parent) !== undefined ? parent : null;
    },
    async writeTextFile(path, content) {
      const slash = path.lastIndexOf('/');
      const parent = lookup(path.slice(0, slash));
      if (typeof parent !== 'object') throw new Error(`폴더가 없습니다: ${path}`);
      parent[path.slice(slash + 1)] = content;
    },
  };
}

export const demoTree: MemoryTree = {
  'README.md': '# 데모 폴더\n\n브라우저에서 실행 중이라 실제 디스크 대신 **데모 폴더**를 보여줍니다.\n',
  기획: {
    'PRD.md': '# PRD\n\n## 목표\n- 메모장처럼 가벼운 편집기\n- 세 가지 모드\n',
    '사진.md': '# 사진\n\n![로고](../image.png)\n\n![[image.png|40]]\n\n![없는 그림](없음.png)\n',
    회의록: {
      '2026-11-01.md': '# 11월 1일 회의\n\n- Explorer 추가 결정\n',
      '2026-11-08.md': '# 11월 8일 회의\n\n- Phase 0 완료\n',
    },
  },
  '아이디어.md': '# 아이디어\n\n## 마인드맵\n### 노드 미리보기\n',
  'image.png': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'notes.txt': '마크다운이 아닌 파일',
  '.git': { HEAD: 'ref: refs/heads/main' },
  '10장.md': '# 10장\n',
  '2장.md': '# 2장\n',
};
