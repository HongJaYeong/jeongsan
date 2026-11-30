import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  HardDrive,
  Home,
  Plus,
  ReceiptText,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { BackupModal } from './components/BackupModal';
import { ExpenseModal } from './components/ExpenseModal';
import { FundBatchEntryModal, WalletModal } from './components/FundActionModal';
import { FundTab } from './components/FundTab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickTransferModal } from './components/QuickTransferModal';
import { SettlementTab } from './components/SettlementTab';
import { TransactionsTab } from './components/TransactionsTab';
import { TripHomeTab } from './components/TripHomeTab';
import { TripSettingsModal } from './components/TripSettingsModal';
import { computeTripSettlement, type SettlementTransfer } from './engine/settlement';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  createId,
  createSampleOsakaTrip,
  duplicateTrip,
  loadAppState,
  saveAppState,
} from './storage/tripStorage';
import type {
  AppState,
  ExchangeRateConfig,
  ExpenseTransaction,
  FundDepositTransaction,
  FundReturnTransaction,
  FundWallet,
  LoanTransaction,
  RepaymentTransaction,
  Trip,
} from './types';

type TabKey = 'home' | 'history' | 'fund' | 'settlement';

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const isOnline = useOnlineStatus();

  // Modal states
  const [expenseModalState, setExpenseModalState] = useState<{
    open: boolean;
    tx?: ExpenseTransaction | null;
    isDuplicate?: boolean;
    presetFundWalletId?: string;
  }>({ open: false });

  const [transferModalState, setTransferModalState] = useState<{
    open: boolean;
    mode: 'loan' | 'repayment';
    tx?: LoanTransaction | RepaymentTransaction | null;
  }>({ open: false, mode: 'loan' });

  const [walletModalState, setWalletModalState] = useState<{
    open: boolean;
    wallet?: FundWallet | null;
  }>({ open: false });

  const [fundBatchModalState, setFundBatchModalState] = useState<{
    open: boolean;
    wallet?: FundWallet;
    actionType: 'deposit' | 'return';
    presetAmounts?: Record<string, number>;
  }>({ open: false, actionType: 'deposit' });

  const [tripSettingsModal, setTripSettingsModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
  }>({ open: false, mode: 'edit' });

  const [backupModalOpen, setBackupModalOpen] = useState(false);

  // Persist to LocalStorage whenever appState changes
  useEffect(() => {
    saveAppState(appState);
  }, [appState]);

  const activeTrip = useMemo(() => {
    if (!appState.activeTripId) return appState.trips[0] ?? null;
    return (
      appState.trips.find((t) => t.id === appState.activeTripId) ??
      appState.trips[0] ??
      null
    );
  }, [appState]);

  const settlementReport = useMemo(() => {
    if (!activeTrip) return null;
    return computeTripSettlement(activeTrip);
  }, [activeTrip]);

  const updateActiveTrip = (updater: (trip: Trip) => Trip) => {
    if (!activeTrip) return;
    setAppState((prev) => ({
      ...prev,
      trips: prev.trips.map((t) =>
        t.id === activeTrip.id ? updater({ ...t, updatedAt: new Date().toISOString() }) : t
      ),
    }));
  };

  // Handlers
  const handleSaveExpense = (
    tx: ExpenseTransaction,
    saveDefaultRate?: ExchangeRateConfig
  ) => {
    updateActiveTrip((trip) => {
      const exists = trip.transactions.some((x) => x.id === tx.id);
      const nextTxs = exists
        ? trip.transactions.map((x) => (x.id === tx.id ? tx : x))
        : [tx, ...trip.transactions];

      const nextRates = saveDefaultRate
        ? { ...trip.exchangeRates, [saveDefaultRate.currencyCode]: saveDefaultRate }
        : trip.exchangeRates;

      return {
        ...trip,
        exchangeRates: nextRates,
        transactions: nextTxs,
        lastUsedPayer: { payerType: tx.payerType, payerId: tx.payerId },
        lastUsedCurrency: tx.currency,
      };
    });
    setExpenseModalState({ open: false });
  };

  const handleSaveLoanOrRepayment = (tx: LoanTransaction | RepaymentTransaction) => {
    updateActiveTrip((trip) => {
      const exists = trip.transactions.some((x) => x.id === tx.id);
      const nextTxs = exists
        ? trip.transactions.map((x) => (x.id === tx.id ? tx : x))
        : [tx, ...trip.transactions];
      return { ...trip, transactions: nextTxs };
    });
    setTransferModalState({ open: false, mode: 'loan' });
  };

  const handleDeleteTransaction = (txId: string) => {
    updateActiveTrip((trip) => ({
      ...trip,
      transactions: trip.transactions.filter((t) => t.id !== txId),
    }));
  };

  const handleSaveWallet = (wallet: FundWallet) => {
    const normalized = wallet.name.trim().toLowerCase();
    if (!normalized) return;
    updateActiveTrip((trip) => {
      const hasDuplicateName = trip.wallets.some(
        (w) => w.id !== wallet.id && w.name.trim().toLowerCase() === normalized
      );
      if (hasDuplicateName) return trip;
      const exists = trip.wallets.some((w) => w.id === wallet.id);
      const nextWallets = exists
        ? trip.wallets.map((w) => (w.id === wallet.id ? wallet : w))
        : [...trip.wallets, wallet];
      return { ...trip, wallets: nextWallets };
    });
    setWalletModalState({ open: false });
  };

  const handleDeleteWallet = (walletId: string) => {
    updateActiveTrip((trip) => ({
      ...trip,
      wallets: trip.wallets.filter((w) => w.id !== walletId),
      transactions: trip.transactions.filter((tx) => {
        if (tx.type === 'expense') {
          return !(tx.payerType === 'fund' && tx.payerId === walletId);
        }
        if (tx.type === 'fund_deposit' || tx.type === 'fund_return') {
          return tx.walletId !== walletId;
        }
        return true;
      }),
      lastUsedPayer:
        trip.lastUsedPayer?.payerType === 'fund' &&
        trip.lastUsedPayer.payerId === walletId
          ? undefined
          : trip.lastUsedPayer,
    }));
    setWalletModalState({ open: false });
  };

  const handleToggleWalletHandling = (
    walletId: string,
    mode: 'record_return' | 'custodian_keeps'
  ) => {
    updateActiveTrip((trip) => ({
      ...trip,
      wallets: trip.wallets.map((w) =>
        w.id === walletId ? { ...w, remainingHandling: mode } : w
      ),
    }));
  };

  const handleSaveFundBatch = (
    txs: (FundDepositTransaction | FundReturnTransaction)[]
  ) => {
    updateActiveTrip((trip) => ({
      ...trip,
      transactions: [...txs, ...trip.transactions],
    }));
    setFundBatchModalState({ open: false, actionType: 'deposit' });
  };

  const handleCompleteSettlementTransfer = (transfer: SettlementTransfer) => {
    if (!activeTrip) return;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const rep: RepaymentTransaction = {
      id: createId('tx'),
      type: 'repayment',
      fromMemberId: transfer.fromMemberId,
      toMemberId: transfer.toMemberId,
      currency: activeTrip.baseCurrency,
      amountMinor: transfer.amountMinor,
      rateSnapshot: {
        baseUnit: 1,
        rateInSettlement: 1,
        isManualSettlementAmount: false,
      },
      settlementAmountMinor: transfer.amountMinor,
      dateTime,
      memo: '최종 정산 송금 완료 체크',
      isFromSettlementCheck: true,
      createdAt: now.toISOString(),
    };
    updateActiveTrip((trip) => ({
      ...trip,
      transactions: [rep, ...trip.transactions],
    }));
  };

  const handleSaveTrip = (savedTrip: Trip) => {
    setAppState((prev) => {
      const exists = prev.trips.some((t) => t.id === savedTrip.id);
      const nextTrips = exists
        ? prev.trips.map((t) => (t.id === savedTrip.id ? savedTrip : t))
        : [savedTrip, ...prev.trips];
      return {
        ...prev,
        activeTripId: savedTrip.id,
        trips: nextTrips,
      };
    });
    setTripSettingsModal({ open: false, mode: 'edit' });
  };

  const handleDuplicateTrip = (source: Trip) => {
    const copy = duplicateTrip(source);
    setAppState((prev) => ({
      ...prev,
      activeTripId: copy.id,
      trips: [copy, ...prev.trips],
    }));
    setTripSettingsModal({ open: false, mode: 'edit' });
  };

  const handleDeleteTrip = (tripId: string) => {
    setAppState((prev) => {
      const nextTrips = prev.trips.filter((t) => t.id !== tripId);
      return {
        ...prev,
        trips: nextTrips,
        activeTripId: nextTrips[0]?.id ?? null,
      };
    });
    setTripSettingsModal({ open: false, mode: 'edit' });
  };

  const handleImportTrip = (imported: Trip) => {
    setAppState((prev) => {
      const nextId = prev.trips.some((t) => t.id === imported.id)
        ? createId('trip')
        : imported.id;
      const tripToAdd = { ...imported, id: nextId };
      return {
        ...prev,
        activeTripId: tripToAdd.id,
        trips: [tripToAdd, ...prev.trips],
      };
    });
  };

  const handleRestoreSampleTrip = () => {
    const sample = createSampleOsakaTrip();
    sample.id = createId('trip_sample');
    setAppState((prev) => ({
      ...prev,
      activeTripId: sample.id,
      trips: [sample, ...prev.trips],
    }));
  };

  const navItems: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'home', label: '여행 홈', icon: <Home className="h-5 w-5" /> },
    { key: 'history', label: '지출 내역', icon: <ReceiptText className="h-5 w-5" /> },
    { key: 'fund', label: '공금', icon: <Wallet className="h-5 w-5" /> },
    { key: 'settlement', label: '정산', icon: <Calculator className="h-5 w-5" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F4FAFF] text-[#1B2A3D] pb-24 md:pb-12">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#CBE2F5] bg-[#F4FAFF]/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-15 max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
          {/* Zone 1: Wordmark + Trip Switcher */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1 md:flex-initial">
            <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#1D70A6] whitespace-nowrap shrink-0">
              정산부탁
            </span>
            {appState.trips.length > 0 && (
              <select
                value={activeTrip?.id ?? ''}
                onChange={(e) => {
                  if (e.target.value === '__NEW__') {
                    setTripSettingsModal({ open: true, mode: 'create' });
                  } else {
                    setAppState((prev) => ({ ...prev, activeTripId: e.target.value }));
                  }
                }}
                aria-label="여행 모임 선택"
                className="min-h-[42px] min-w-0 flex-1 max-w-[190px] sm:max-w-[260px] rounded-xl border border-[#CBE2F5] bg-white px-2.5 text-sm font-bold text-[#1B2A3D] focus:border-[#1D70A6] focus:outline-none"
              >
                {appState.trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.isSample ? `[예시] ${t.name}` : t.name}
                  </option>
                ))}
                <option value="__NEW__">+ 새 여행·모임 만들기</option>
              </select>
            )}
          </div>

          {/* Zone 2: Desktop single-line nav links */}
          {activeTrip && (
            <nav className="hidden md:flex items-center gap-6 text-base font-semibold">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === item.key
                      ? 'font-display font-bold text-[#1D70A6] underline decoration-2 decoration-[#E36495] underline-offset-8'
                      : 'text-[#4E6278] hover:text-[#1B2A3D]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          )}

          {/* Zone 3: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {activeTrip && (
              <>
                <button
                  type="button"
                  onClick={() => setBackupModalOpen(true)}
                  className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[#CBE2F5] bg-white text-[#4E6278] hover:bg-[#EAF5FF] hover:text-[#1B2A3D]"
                  aria-label="데이터 백업 및 복원"
                  title="데이터 백업 및 복원"
                >
                  <HardDrive className="h-4.5 w-4.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpenseModalState({
                      open: true,
                      tx: null,
                      isDuplicate: false,
                    })
                  }
                  className="hidden md:inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1D70A6] px-4 text-sm font-bold text-white hover:bg-[#165A87] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  지출 추가
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div className="border-b border-[#F3DF9B] bg-[#FFF8DF] px-4 py-2.5 text-center text-sm font-semibold text-[#855A00]">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-4 w-4 shrink-0" />
            오프라인 상태입니다 · 기기에 저장된 기록 조회 및 정산 계산이 정상 작동합니다.
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 sm:pt-7">
        {!activeTrip || !settlementReport ? (
          <div className="mx-auto max-w-md rounded-3xl border border-[#CBE2F5] bg-white p-8 text-center space-y-4 mt-8">
            <h1 className="text-2xl font-extrabold text-[#1B2A3D]">
              즐거웠던 기억만 남도록
            </h1>
            <p className="text-base text-[#4E6278] leading-relaxed">
              복잡한 여행·모임 정산은 정산부탁에 맡기세요. 회원가입 없이 지금 바로 첫 모임을
              만들 수 있습니다.
            </p>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => setTripSettingsModal({ open: true, mode: 'create' })}
                className="w-full min-h-[50px] rounded-2xl bg-[#1D70A6] text-base font-bold text-white hover:bg-[#165A87]"
              >
                새 여행·모임 만들기
              </button>
              <button
                type="button"
                onClick={handleRestoreSampleTrip}
                className="w-full min-h-[48px] rounded-2xl border border-[#F6C8DB] bg-[#FFF0F6] text-base font-semibold text-[#A82A5D] hover:bg-[#FFE3EE]"
              >
                오사카 예시 모임 불러오기
              </button>
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <TripHomeTab
                trip={activeTrip}
                report={settlementReport}
                onAddExpense={() =>
                  setExpenseModalState({ open: true, tx: null, isDuplicate: false })
                }
                onAddLoan={() =>
                  setTransferModalState({ open: true, mode: 'loan', tx: null })
                }
                onAddRepayment={() =>
                  setTransferModalState({ open: true, mode: 'repayment', tx: null })
                }
                onOpenSettings={() =>
                  setTripSettingsModal({ open: true, mode: 'edit' })
                }
                onCreateNewTrip={() =>
                  setTripSettingsModal({ open: true, mode: 'create' })
                }
                onDeleteSampleTrip={
                  activeTrip.isSample
                    ? () => handleDeleteTrip(activeTrip.id)
                    : undefined
                }
                onNavigateTab={setActiveTab}
                onEditExpense={(tx) =>
                  setExpenseModalState({ open: true, tx, isDuplicate: false })
                }
              />
            )}

            {activeTab === 'history' && (
              <TransactionsTab
                trip={activeTrip}
                onEditExpense={(tx) =>
                  setExpenseModalState({ open: true, tx, isDuplicate: false })
                }
                onDuplicateExpense={(tx) =>
                  setExpenseModalState({ open: true, tx, isDuplicate: true })
                }
                onEditLoanOrRepayment={(tx) =>
                  setTransferModalState({
                    open: true,
                    mode: tx.type === 'loan' ? 'loan' : 'repayment',
                    tx,
                  })
                }
                onDeleteTransaction={handleDeleteTransaction}
              />
            )}

            {activeTab === 'fund' && (
              <FundTab
                trip={activeTrip}
                report={settlementReport}
                onCreateWallet={() => setWalletModalState({ open: true, wallet: null })}
                onEditWallet={(wallet) => setWalletModalState({ open: true, wallet })}
                onToggleRemainingHandling={handleToggleWalletHandling}
                onDepositToWallet={(wallet) =>
                  setFundBatchModalState({
                    open: true,
                    wallet,
                    actionType: 'deposit',
                  })
                }
                onReturnFromWallet={(wallet, presetAmounts) =>
                  setFundBatchModalState({
                    open: true,
                    wallet,
                    actionType: 'return',
                    presetAmounts,
                  })
                }
                onAddFundExpense={(wallet) => {
                  updateActiveTrip((t) => ({
                    ...t,
                    lastUsedPayer: { payerType: 'fund', payerId: wallet.id },
                    lastUsedCurrency: wallet.currency,
                  }));
                  setExpenseModalState({
                    open: true,
                    tx: null,
                    isDuplicate: false,
                    presetFundWalletId: wallet.id,
                  });
                }}
              />
            )}

            {activeTab === 'settlement' && (
              <SettlementTab
                trip={activeTrip}
                report={settlementReport}
                onCompleteTransfer={handleCompleteSettlementTransfer}
                onUndoCompletedTransfer={handleDeleteTransaction}
                onRecordPendingWalletReturn={(walletId, presetAmounts) => {
                  const targetWallet = activeTrip.wallets.find((w) => w.id === walletId);
                  if (!targetWallet) return;
                  setFundBatchModalState({
                    open: true,
                    wallet: targetWallet,
                    actionType: 'return',
                    presetAmounts,
                  });
                }}
                onOpenBackupModal={() => setBackupModalOpen(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Floating Quick Add Button + Fixed Bottom Nav */}
      {activeTrip && (
        <>
          <button
            type="button"
            onClick={() =>
              setExpenseModalState({ open: true, tx: null, isDuplicate: false })
            }
            className="fixed bottom-21 right-4 z-40 flex min-h-[52px] items-center gap-1.5 rounded-2xl bg-[#1D70A6] px-4 py-2.5 text-base font-bold text-white shadow-lg shadow-[#1D70A6]/25 active:scale-[0.97] md:hidden"
            aria-label="지출 추가"
          >
            <Plus className="h-5 w-5" />
            지출 추가
          </button>

          <nav
            className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#CBE2F5] bg-white/95 backdrop-blur-md pb-safe md:hidden"
            aria-label="하단 내비게이션"
          >
            <div className="grid min-h-[68px] grid-cols-4 items-center py-1">
              {navItems.map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`flex h-full flex-col items-center justify-center gap-0.5 px-1 text-xs leading-tight transition-colors ${
                      active ? 'font-display font-bold text-[#1D70A6]' : 'text-[#4E6278]'
                    }`}
                  >
                    {item.icon}
                    <span className="whitespace-nowrap">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}

      {/* Modals */}
      {expenseModalState.open && activeTrip && settlementReport && (
        <ExpenseModal
          trip={
            expenseModalState.presetFundWalletId
              ? {
                  ...activeTrip,
                  lastUsedPayer: {
                    payerType: 'fund',
                    payerId: expenseModalState.presetFundWalletId,
                  },
                }
              : activeTrip
          }
          walletSummaries={settlementReport.walletSummaries}
          initialExpense={expenseModalState.tx}
          isDuplicate={expenseModalState.isDuplicate}
          onSave={handleSaveExpense}
          onClose={() => setExpenseModalState({ open: false })}
        />
      )}

      {transferModalState.open && activeTrip && (
        <QuickTransferModal
          trip={activeTrip}
          mode={transferModalState.mode}
          initialTx={transferModalState.tx}
          onSave={handleSaveLoanOrRepayment}
          onClose={() => setTransferModalState({ open: false, mode: 'loan' })}
        />
      )}

      {walletModalState.open && activeTrip && (
        <WalletModal
          trip={activeTrip}
          initialWallet={walletModalState.wallet}
          onSave={handleSaveWallet}
          onDelete={handleDeleteWallet}
          onClose={() => setWalletModalState({ open: false })}
        />
      )}

      {fundBatchModalState.open &&
        activeTrip &&
        fundBatchModalState.wallet && (
          <FundBatchEntryModal
            trip={activeTrip}
            wallet={fundBatchModalState.wallet}
            actionType={fundBatchModalState.actionType}
            presetAmountsOriginalMinor={fundBatchModalState.presetAmounts}
            onSaveBatch={handleSaveFundBatch}
            onClose={() =>
              setFundBatchModalState({ open: false, actionType: 'deposit' })
            }
          />
        )}

      {tripSettingsModal.open && (
        <TripSettingsModal
          mode={tripSettingsModal.mode}
          initialTrip={tripSettingsModal.mode === 'edit' ? activeTrip : null}
          canDeleteTrip={appState.trips.length > 0}
          onSaveTrip={handleSaveTrip}
          onDuplicateTrip={handleDuplicateTrip}
          onDeleteTrip={handleDeleteTrip}
          onClose={() => setTripSettingsModal({ open: false, mode: 'edit' })}
        />
      )}

      {backupModalOpen && activeTrip && (
        <BackupModal
          activeTrip={activeTrip}
          onImportTrip={handleImportTrip}
          onRestoreSampleTrip={handleRestoreSampleTrip}
          onClose={() => setBackupModalOpen(false)}
        />
      )}
    </div>
  );
}
