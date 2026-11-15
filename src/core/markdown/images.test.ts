import { describe, expect, it } from 'vitest';
import { renderBlocks } from './blocks';
import { findWikiImages, imageType, isRemoteSrc, resolveImagePath } from './images';

describe('resolveImagePath', () => {
  const doc = 'C:\\notes\\기획\\PRD.md';

  it('relative paths are from the markdown file', () => {
    expect(resolveImagePath('images/a.png', doc)).toBe('C:\\notes\\기획\\images\\a.png');
    expect(resolveImagePath('./a.png', doc)).toBe('C:\\notes\\기획\\a.png');
    expect(resolveImagePath('../img/a.png', doc)).toBe('C:\\notes\\img\\a.png');
    expect(resolveImagePath('a.png', '/demo/기획/PRD.md')).toBe('/demo/기획/a.png');
  });

  it('decodes %20 and drops ?query / #hash', () => {
    expect(resolveImagePath('my%20pic.png?v=2#x', doc)).toBe('C:\\notes\\기획\\my pic.png');
    expect(resolveImagePath('사진 1.png', doc)).toBe('C:\\notes\\기획\\사진 1.png');
  });

  it('absolute and file: paths', () => {
    expect(resolveImagePath('D:/pics/a.png', doc)).toBe('D:\\pics\\a.png');
    expect(resolveImagePath('file:///D:/pics/a%20b.png', doc)).toBe('D:\\pics\\a b.png');
    expect(resolveImagePath('/assets/a.png', doc, 'C:\\notes')).toBe('C:\\notes\\assets\\a.png');
    expect(resolveImagePath('/home/me/a.png', '/demo/a.md')).toBe('/home/me/a.png');
    expect(resolveImagePath('..\\..\\..\\a.png', doc)).toBe('C:\\a.png');
  });

  it('web addresses and unsaved documents are left alone', () => {
    expect(resolveImagePath('https://x.com/a.png', doc)).toBeNull();
    expect(resolveImagePath('data:image/png;base64,AA', doc)).toBeNull();
    expect(resolveImagePath('a.png', null)).toBeNull();
    expect(isRemoteSrc('blob:http://x/1')).toBe(true);
    expect(isRemoteSrc('C:\\a.png')).toBe(false);
  });
});

describe('wiki image embeds', () => {
  it('finds Obsidian image embeds with an optional size', () => {
    const t = 'a ![[사진.png]] b ![[x.jpg|300]] ![[노트]] ![[y.webp|20x10]]';
    const at = (s: string) => ({ index: t.indexOf(s), length: s.length });
    expect(findWikiImages(t)).toEqual([
      { ...at('![[사진.png]]'), target: '사진.png', width: undefined, height: undefined },
      { ...at('![[x.jpg|300]]'), target: 'x.jpg', width: 300, height: undefined },
      { ...at('![[y.webp|20x10]]'), target: 'y.webp', width: 20, height: 10 },
    ]);
    expect(imageType('A.PNG')).toBe('image/png');
    expect(imageType('a.md')).toBeNull();
  });

  it('renders embeds as images and keeps other text', () => {
    const [p] = renderBlocks('앞 ![[사진.png|200]] 뒤 ![[노트]]\n');
    expect(p.html).toBe('<p>앞 <img src="사진.png" alt="사진.png" data-wiki="" width="200"> 뒤 ![[노트]]</p>');
  });
});
