'use client';

import { useEffect } from 'react';

import {
  isPreviewEmbedded,
  shouldBlockPreviewKeydown,
  shouldBlockPreviewNavigation,
} from '@/lib/preview-link-guard';

/**
 * Обезвреживает все ссылки и отправку форм внутри iframe предпросмотра.
 *
 * @remarks
 * Для обычного посетителя (когда страница не вложена в iframe) ничего не вешает.
 * Внутри Live Preview перехватывает клики, колёсико (auxclick), Enter на ссылках
 * и submit на формах в фазе capture, чтобы превью не уходило со страницы.
 */
export function PreviewLinkGuard() {
  useEffect(() => {
    if (!isPreviewEmbedded(window)) return;

    const onClick = (event: MouseEvent) => {
      if (shouldBlockPreviewNavigation(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const onKeydown = (event: KeyboardEvent) => {
      if (shouldBlockPreviewKeydown(event.key, event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const onSubmit = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
    document.addEventListener('keydown', onKeydown, true);
    document.addEventListener('submit', onSubmit, true);

    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onClick, true);
      document.removeEventListener('keydown', onKeydown, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, []);

  return null;
}
