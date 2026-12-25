import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { shopSettings } from 'contracts';

import { PaymentDetails } from './PaymentDetails';

describe('PaymentDetails', () => {
  it('возвращает пусто, когда не заполнены ни реквизиты, ни примечание', () => {
    const html = renderToStaticMarkup(<PaymentDetails shop={shopSettings(null)} note={null} />);
    expect(html).toBe('');
  });

  it('показывает кнопки копирования для всех номеров и получателя для СБП и карты', () => {
    const shop = shopSettings({
      payee: {
        name: 'ИП Иванов И. И.',
        inn: '550123456789',
        account: '40802810000000000001',
        bank: 'Т-Банк',
        bik: '044525974',
        corrAccount: '30101810145250000974',
      },
      sbp: { phone: '+7 999 111-22-33', bank: 'Т-Банк', recipient: 'Иван И.' },
      card: '2200 7007 1111 2222',
      cardRecipient: 'Мария П.',
    });
    const html = renderToStaticMarkup(
      <PaymentDetails shop={shop} note="В назначении укажите номер." />,
    );
    expect(html).toContain('В назначении укажите номер.');
    expect(html).toContain('Скопировать: ИНН');
    expect(html).toContain('Скопировать: Расчётный счёт');
    expect(html).toContain('Скопировать: БИК');
    expect(html).toContain('Скопировать: Корр. счёт');
    expect(html).toContain('Скопировать: номер телефона СБП');
    expect(html).toContain('Скопировать: номер карты');
    expect(html).toContain('получатель: Иван И.');
    expect(html).toContain('получатель: Мария П.');
  });

  it('подставляет payee.name, если отдельный получатель СБП или карты не указан', () => {
    const shop = shopSettings({
      payee: { name: 'Иван И.' },
      sbp: { phone: '+7 999 000-00-00' },
      card: '2200 0000 0000 0000',
    });
    const html = renderToStaticMarkup(<PaymentDetails shop={shop} />);
    expect(html).toContain('получатель: Иван И.');
    expect(html).toContain('Скопировать: номер телефона СБП');
    expect(html).toContain('Скопировать: номер карты');
  });
});
