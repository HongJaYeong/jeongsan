import { formatMoney } from '../engine/currency';
import type { TripSettlementReport } from '../engine/settlement';
import type { Trip } from '../types';

export function buildSettlementShareText(
  trip: Trip,
  report: TripSettlementReport,
  format: 'kakao' | 'plain'
): string {
  const memberName = (id: string) =>
    trip.members.find((m) => m.id === id)?.name ?? '알 수 없음';
  const fmt = (minor: number) =>
    formatMoney(minor, trip.baseCurrency, trip.customCurrencies);

  const dateLine =
    trip.startDate || trip.endDate
      ? `${trip.startDate || ''} ~ ${trip.endDate || ''}`.trim()
      : '';

  const lines: string[] = [];

  if (format === 'kakao') {
    lines.push(`[정산부탁] ${trip.name} 정산 결과`);
    if (dateLine) lines.push(`기간: ${dateLine}`);
    lines.push(`총 여행 경비: ${fmt(report.totalTripExpenseMinor)}`);
    lines.push('');
    lines.push('▶ 참여자별 소비 부담액');
    for (const ms of report.memberSummaries) {
      const status =
        ms.netBalanceMinor > 0
          ? `받을 돈 ${fmt(ms.netBalanceMinor)}`
          : ms.netBalanceMinor < 0
            ? `보낼 돈 ${fmt(Math.abs(ms.netBalanceMinor))}`
            : '정산 완료';
      lines.push(`· ${ms.member.name}: 소비 ${fmt(ms.consumedMinor)} (${status})`);
    }
    lines.push('');
    lines.push('▶ 최종 송금 안내');
    if (report.recommendedTransfers.length === 0) {
      lines.push('모든 정산이 완료되었습니다!');
    } else {
      for (const tr of report.recommendedTransfers) {
        lines.push(`· ${memberName(tr.fromMemberId)} → ${memberName(tr.toMemberId)} : ${fmt(tr.amountMinor)}`);
      }
    }
    if (report.pendingWalletReturns.length > 0) {
      lines.push('');
      lines.push('▶ 공금 지갑에서 따로 돌려받을 금액');
      for (const pw of report.pendingWalletReturns) {
        lines.push(
          `[${pw.walletName}] 잔액 ${formatMoney(pw.remainingOriginalMinor, pw.currency, trip.customCurrencies)}`
        );
        for (const mr of pw.memberReturns) {
          lines.push(
            `· ${memberName(mr.memberId)}: ${formatMoney(mr.originalAmountMinor, pw.currency, trip.customCurrencies)} 수령`
          );
        }
      }
    }
    lines.push('');
    lines.push('즐거웠던 기억만 남도록, 복잡한 계산은 정산부탁.');
  } else {
    lines.push(`${trip.name} 정산 요약`);
    if (dateLine) lines.push(dateLine);
    lines.push(`총 지출: ${fmt(report.totalTripExpenseMinor)}`);
    lines.push('');
    lines.push('참여자별 현황:');
    for (const ms of report.memberSummaries) {
      lines.push(
        `- ${ms.member.name}: 결제 ${fmt(ms.directPaidMinor)} / 부담 ${fmt(ms.consumedMinor)} / 순정산 ${formatMoney(ms.netBalanceMinor, trip.baseCurrency, trip.customCurrencies, { showSign: true })}`
      );
    }
    lines.push('');
    lines.push('송금 목록:');
    if (report.recommendedTransfers.length === 0) {
      lines.push('- 추가 송금 없음');
    } else {
      for (const tr of report.recommendedTransfers) {
        lines.push(`- ${memberName(tr.fromMemberId)} -> ${memberName(tr.toMemberId)}: ${fmt(tr.amountMinor)}`);
      }
    }
    if (report.pendingWalletReturns.length > 0) {
      lines.push('');
      lines.push('공금 지갑에서 따로 돌려받을 금액:');
      for (const pw of report.pendingWalletReturns) {
        lines.push(
          `- ${pw.walletName} (잔액 ${formatMoney(pw.remainingOriginalMinor, pw.currency, trip.customCurrencies)}): ` +
            pw.memberReturns
              .map(
                (mr) =>
                  `${memberName(mr.memberId)} ${formatMoney(mr.originalAmountMinor, pw.currency, trip.customCurrencies)}`
              )
              .join(', ')
        );
      }
    }
  }

  return lines.join('\n');
}

export function buildTripCsv(trip: Trip): string {
  const memberName = (id: string) =>
    trip.members.find((m) => m.id === id)?.name ?? '알 수 없음';
  const walletName = (id: string) =>
    trip.wallets.find((w) => w.id === id)?.name ?? '공금 지갑';

  const escapeCsv = (val: string) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headers = [
    '유형',
    '일시',
    '항목/내용',
    '카테고리',
    '결제자/보낸이',
    '대상/받는이',
    '결제통화',
    '원화/외화원금',
    '정산통화환산액',
    '적용환율',
    '메모',
  ];

  const rows: string[][] = [headers];

  for (const tx of trip.transactions) {
    if (tx.type === 'expense') {
      const payer =
        tx.payerType === 'member' ? memberName(tx.payerId) : `[공금] ${walletName(tx.payerId)}`;
      const beneficiaries = Object.entries(tx.finalSharesSettlementMinor)
        .map(([id, amt]) => `${memberName(id)}(${formatMoney(amt, trip.baseCurrency, trip.customCurrencies)})`)
        .join(' / ');
      rows.push([
        '일반지출',
        tx.dateTime,
        tx.title,
        tx.category,
        payer,
        beneficiaries,
        tx.currency,
        formatMoney(tx.originalAmountMinor, tx.currency, trip.customCurrencies),
        formatMoney(tx.settlementAmountMinor, trip.baseCurrency, trip.customCurrencies),
        `${tx.rateSnapshot.baseUnit} ${tx.currency} = ${tx.rateSnapshot.rateInSettlement} ${trip.baseCurrency}`,
        tx.memo ?? '',
      ]);
    } else if (tx.type === 'loan') {
      rows.push([
        '대여',
        tx.dateTime,
        '개인 간 대여',
        '-',
        memberName(tx.lenderId),
        memberName(tx.borrowerId),
        tx.currency,
        formatMoney(tx.amountMinor, tx.currency, trip.customCurrencies),
        formatMoney(tx.settlementAmountMinor, trip.baseCurrency, trip.customCurrencies),
        `${tx.rateSnapshot.baseUnit} ${tx.currency} = ${tx.rateSnapshot.rateInSettlement} ${trip.baseCurrency}`,
        tx.memo ?? '',
      ]);
    } else if (tx.type === 'repayment') {
      rows.push([
        '중간정산',
        tx.dateTime,
        tx.isFromSettlementCheck ? '정산 송금 완료' : '중간 정산 송금',
        '-',
        memberName(tx.fromMemberId),
        memberName(tx.toMemberId),
        tx.currency,
        formatMoney(tx.amountMinor, tx.currency, trip.customCurrencies),
        formatMoney(tx.settlementAmountMinor, trip.baseCurrency, trip.customCurrencies),
        `${tx.rateSnapshot.baseUnit} ${tx.currency} = ${tx.rateSnapshot.rateInSettlement} ${trip.baseCurrency}`,
        tx.memo ?? '',
      ]);
    } else if (tx.type === 'fund_deposit') {
      rows.push([
        '공금납입',
        tx.dateTime,
        walletName(tx.walletId),
        '-',
        memberName(tx.memberId),
        walletName(tx.walletId),
        tx.currency,
        formatMoney(tx.amountMinor, tx.currency, trip.customCurrencies),
        formatMoney(tx.settlementAmountMinor, trip.baseCurrency, trip.customCurrencies),
        `${tx.rateSnapshot.baseUnit} ${tx.currency} = ${tx.rateSnapshot.rateInSettlement} ${trip.baseCurrency}`,
        tx.memo ?? '',
      ]);
    } else {
      rows.push([
        '공금반환',
        tx.dateTime,
        walletName(tx.walletId),
        '-',
        walletName(tx.walletId),
        memberName(tx.memberId),
        tx.currency,
        formatMoney(tx.amountMinor, tx.currency, trip.customCurrencies),
        formatMoney(tx.settlementAmountMinor, trip.baseCurrency, trip.customCurrencies),
        `${tx.rateSnapshot.baseUnit} ${tx.currency} = ${tx.rateSnapshot.rateInSettlement} ${trip.baseCurrency}`,
        tx.memo ?? '',
      ]);
    }
  }

  // UTF-8 BOM for clean Excel Korean rendering
  return '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates a high-DPI PNG settlement card image entirely client-side using HTML5 Canvas.
 */
export async function generateSettlementCardPng(
  trip: Trip,
  report: TripSettlementReport
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const memberName = (id: string) =>
    trip.members.find((m) => m.id === id)?.name ?? '알 수 없음';
  const fmt = (minor: number) =>
    formatMoney(minor, trip.baseCurrency, trip.customCurrencies);

  const transfersCount = Math.max(1, report.recommendedTransfers.length);
  const membersCount = report.memberSummaries.length;
  const pendingWalletRowCount = report.pendingWalletReturns.reduce(
    (sum, pw) => sum + 1 + pw.memberReturns.length,
    0
  );
  const pendingSectionHeight =
    report.pendingWalletReturns.length > 0 ? 86 + pendingWalletRowCount * 44 : 0;
  const width = 840;
  const height =
    420 + membersCount * 54 + transfersCount * 60 + pendingSectionHeight + 115;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background Soft Pastel Sky
  ctx.fillStyle = '#F4FAFF';
  ctx.fillRect(0, 0, width, height);

  // Main Card Container
  const pad = 36;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, pad, pad, cardW, cardH, 28);
  ctx.fill();
  ctx.strokeStyle = '#CBE2F5';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top sky-blue header band
  ctx.fillStyle = '#1D70A6';
  roundRectTop(ctx, pad, pad, cardW, 136, 28);
  ctx.fill();

  // Tri-pastel decorative stripe along bottom of header band (sky / pink / yellow)
  const segW = cardW / 3;
  ctx.fillStyle = '#9AD4FA';
  ctx.fillRect(pad, pad + 130, segW, 6);
  ctx.fillStyle = '#F7A8C8';
  ctx.fillRect(pad + segW, pad + 130, segW, 6);
  ctx.fillStyle = '#FFE27A';
  ctx.fillRect(pad + segW * 2, pad + 130, segW, 6);

  // Brand tag & Trip Title
  ctx.fillStyle = '#DCF0FF';
  ctx.font = '400 20px "KNPSKkomi", sans-serif';
  ctx.fillText('정산부탁 · 최종 정산서', pad + 36, pad + 44, cardW - 72);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 36px "TTPinkfongBabyShark", sans-serif';
  ctx.fillText(trip.name, pad + 36, pad + 96, cardW - 72);

  // Total Expense Summary
  let y = pad + 186;
  ctx.fillStyle = '#4E6278';
  ctx.font = '400 20px "KNPSKkomi", sans-serif';
  ctx.fillText('총 여행 경비', pad + 36, y);

  ctx.fillStyle = '#1B2A3D';
  ctx.font = '700 38px "TTPinkfongBabyShark", sans-serif';
  ctx.fillText(fmt(report.totalTripExpenseMinor), pad + 36, y + 46, cardW - 72);

  y += 92;
  drawDivider(ctx, pad + 36, y, cardW - 72);
  y += 40;

  // Section 1: Member burdens
  ctx.fillStyle = '#1B2A3D';
  ctx.font = '700 24px "TTPinkfongBabyShark", sans-serif';
  ctx.fillText('참여자별 소비 부담', pad + 36, y);
  y += 28;

  for (const ms of report.memberSummaries) {
    y += 48;
    ctx.fillStyle = '#1B2A3D';
    ctx.font = '700 22px "TTPinkfongBabyShark", sans-serif';
    ctx.fillText(
      `${ms.member.emoji ? ms.member.emoji + ' ' : ''}${ms.member.name}`,
      pad + 36,
      y,
      205
    );

    ctx.fillStyle = '#4E6278';
    ctx.font = '400 20px "KNPSKkomi", sans-serif';
    ctx.fillText(`소비 ${fmt(ms.consumedMinor)}`, pad + 260, y, 240);

    const netText =
      ms.netBalanceMinor > 0
        ? `받을 돈 ${fmt(ms.netBalanceMinor)}`
        : ms.netBalanceMinor < 0
          ? `보낼 돈 ${fmt(Math.abs(ms.netBalanceMinor))}`
          : '정산 완료';
    ctx.fillStyle =
      ms.netBalanceMinor > 0 ? '#145987' : ms.netBalanceMinor < 0 ? '#B83268' : '#4E6278';
    ctx.font = '700 21px "TTPinkfongBabyShark", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(netText, width - pad - 36, y, 220);
    ctx.textAlign = 'left';
  }

  y += 42;
  drawDivider(ctx, pad + 36, y, cardW - 72);
  y += 46;

  // Section 2: Transfers
  ctx.fillStyle = '#1B2A3D';
  ctx.font = '700 24px "TTPinkfongBabyShark", sans-serif';
  ctx.fillText('최종 송금 안내', pad + 36, y);
  y += 24;

  if (report.recommendedTransfers.length === 0) {
    y += 46;
    ctx.fillStyle = '#145987';
    ctx.font = '700 22px "TTPinkfongBabyShark", sans-serif';
    ctx.fillText('모든 정산이 완료되어 추가 송금이 없습니다.', pad + 36, y, cardW - 72);
  } else {
    for (const tr of report.recommendedTransfers) {
      y += 54;
      ctx.fillStyle = '#EAF5FF';
      roundRect(ctx, pad + 36, y - 34, cardW - 72, 46, 12);
      ctx.fill();

      ctx.fillStyle = '#1B2A3D';
      ctx.font = '400 22px "KNPSKkomi", sans-serif';
      ctx.fillText(
        `${memberName(tr.fromMemberId)}  →  ${memberName(tr.toMemberId)}`,
        pad + 56,
        y - 3,
        420
      );

      ctx.fillStyle = '#145987';
      ctx.font = '700 24px "TTPinkfongBabyShark", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(fmt(tr.amountMinor), width - pad - 56, y - 3, 220);
      ctx.textAlign = 'left';
    }
  }

  // Section 3 (optional): Separate pending wallet returns
  if (report.pendingWalletReturns.length > 0) {
    y += 42;
    drawDivider(ctx, pad + 36, y, cardW - 72);
    y += 44;

    ctx.fillStyle = '#855A00';
    ctx.font = '700 23px "TTPinkfongBabyShark", sans-serif';
    ctx.fillText('공금 지갑에서 따로 돌려받을 금액', pad + 36, y);
    y += 18;

    for (const pw of report.pendingWalletReturns) {
      y += 38;
      ctx.fillStyle = '#4E6278';
      ctx.font = '700 19px "TTPinkfongBabyShark", sans-serif';
      ctx.fillText(
        `${pw.walletName} (잔액 ${formatMoney(pw.remainingOriginalMinor, pw.currency, trip.customCurrencies)})`,
        pad + 36,
        y,
        cardW - 72
      );

      for (const mr of pw.memberReturns) {
        y += 44;
        ctx.fillStyle = '#FFF8DF';
        roundRect(ctx, pad + 36, y - 30, cardW - 72, 38, 10);
        ctx.fill();

        ctx.fillStyle = '#1B2A3D';
        ctx.font = '400 20px "KNPSKkomi", sans-serif';
        ctx.fillText(memberName(mr.memberId), pad + 54, y - 4, 380);

        ctx.fillStyle = '#855A00';
        ctx.font = '700 21px "TTPinkfongBabyShark", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(
          `${formatMoney(mr.originalAmountMinor, pw.currency, trip.customCurrencies)} 수령`,
          width - pad - 54,
          y - 4,
          260
        );
        ctx.textAlign = 'left';
      }
    }
  }

  // Footer slogan
  ctx.fillStyle = '#4E6278';
  ctx.font = '400 18px "KNPSKkomi", sans-serif';
  ctx.fillText(
    '즐거웠던 기억만 남도록, 복잡한 계산은 정산부탁.',
    pad + 36,
    height - pad - 28,
    cardW - 72
  );

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

function drawDivider(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.strokeStyle = '#CBE2F5';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.stroke();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function roundRectTop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
