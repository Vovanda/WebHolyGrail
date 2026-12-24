import { describe, expect, it } from 'vitest';

import { shouldCloseOnOutsideClick, type OutsideClickInput } from './useOutsideClose';

function input(over: Partial<OutsideClickInput>): OutsideClickInput {
  return {
    keepOpenOnDesktop: true,
    docked: true,
    insidePanel: false,
    insideTrigger: false,
    insidePortal: false,
    detailLink: false,
    keepTarget: false,
    ...over,
  };
}

describe('shouldCloseOnOutsideClick', () => {
  it.each([
    ['режим рядом + keepOpenOnDesktop=true: клик мимо не закрывает', {}, false],
    [
      'режим поверх (телефон/узкое окно) + keepOpenOnDesktop=true: клик мимо закрывает',
      { docked: false },
      true,
    ],
    [
      'режим рядом + keepOpenOnDesktop=false: клик мимо закрывает',
      { keepOpenOnDesktop: false },
      true,
    ],
    [
      'режим рядом + keepOpenOnDesktop=false, но клик по [data-side-panel-keep]: не закрывает',
      { keepOpenOnDesktop: false, keepTarget: true },
      false,
    ],
    [
      'режим поверх + клик по [data-side-panel-keep]: закрывает',
      { docked: false, keepTarget: true },
      true,
    ],
    ['клик внутри панели: не закрывает', { docked: false, insidePanel: true }, false],
    ['клик по кнопке открытия: не закрывает', { docked: false, insideTrigger: true }, false],
    ['клик внутри лайтбокса/диалога: не закрывает', { docked: false, insidePortal: true }, false],
    [
      'клик по ссылке #d= (другая карточка): не закрывает',
      { docked: false, detailLink: true },
      false,
    ],
  ] as const)('%s', (_name, over, expected) => {
    expect(shouldCloseOnOutsideClick(input(over))).toBe(expected);
  });
});
