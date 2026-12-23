import { describe, expect, it } from 'vitest';

import { channelFrom, displayChannelTitle } from './channel';

describe('адрес канала channelFrom', () => {
  it('транслитирует имя', () => {
    expect(channelFrom('Иван Петров', 'ivan@site.ru')).toBe('ivan-petrov');
  });

  it('при пустом имени берёт часть почты до собаки', () => {
    expect(channelFrom('', 'olga@site.ru')).toBe('olga');
  });

  it('без имени и почты - user', () => {
    expect(channelFrom(null, null)).toBe('user');
  });
});

describe('публичное название канала displayChannelTitle', () => {
  it('явное название канала главнее личного имени', () => {
    expect(displayChannelTitle('Студия Ивана', 'Иван Петров')).toBe('Студия Ивана');
  });

  it('пустое название канала падает на личное имя', () => {
    expect(displayChannelTitle('', 'Иван Петров')).toBe('Иван Петров');
    expect(displayChannelTitle(null, 'Иван Петров')).toBe('Иван Петров');
    expect(displayChannelTitle('   ', 'Иван Петров')).toBe('Иван Петров');
  });

  it('без названия и без имени - null', () => {
    expect(displayChannelTitle(null, null)).toBeNull();
    expect(displayChannelTitle('', '')).toBeNull();
  });

  it('название из одних пробелов не считается заданным', () => {
    expect(displayChannelTitle('   ', 'Ольга')).toBe('Ольга');
  });
});
