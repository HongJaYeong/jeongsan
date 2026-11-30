import React, { useRef, useState } from 'react';
import { AlertTriangle, Download, RotateCcw, Upload, X } from 'lucide-react';
import {
  parseTripBackup,
  serializeTripBackup,
} from '../storage/tripStorage';
import type { Trip } from '../types';
import { triggerFileDownload } from '../utils/exportUtils';

interface BackupModalProps {
  activeTrip: Trip;
  onImportTrip: (trip: Trip) => void;
  onRestoreSampleTrip: () => void;
  onClose: () => void;
}

export const BackupModal: React.FC<BackupModalProps> = ({
  activeTrip,
  onImportTrip,
  onRestoreSampleTrip,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const handleExportJson = () => {
    const json = serializeTripBackup(activeTrip);
    const safeName = activeTrip.name.replace(/[^\w가-힣-]+/g, '_');
    triggerFileDownload(
      `정산부탁_${safeName}_백업.json`,
      json,
      'application/json;charset=utf-8'
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = parseTripBackup(text);
      onImportTrip(restored);
      setImportSuccess(`"${restored.name}" 모임 데이터를 성공적으로 복원했습니다.`);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : '파일을 읽는 중 오류가 발생했습니다.'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4">
      <div className="flex max-h-[90vh] w-full flex-col rounded-t-3xl border border-[#CBE2F5] bg-[#F4FAFF] shadow-2xl md:max-w-lg md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#CBE2F5] bg-white px-5 py-4 rounded-t-3xl">
          <h2 className="text-xl font-bold text-[#1B2A3D]">데이터 백업 및 복원</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#4E6278] hover:bg-[#EAF5FF]"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF] p-4 text-sm leading-relaxed text-[#5C4916]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#855A00]" />
            <div>
              <strong className="text-[#1B2A3D]">저장 공간 안내</strong>
              <p className="mt-1">
                정산부탁은 서버나 회원가입 없이 현재 기기 브라우저 내부(LocalStorage)에 모든
                기록을 저장합니다. 브라우저 캐시·사이트 데이터를 삭제하면 기록이 함께 사라질 수
                있으므로, 중요한 여행 정산 내역은 JSON 파일로 백업해 두세요.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
            <h3 className="text-base font-bold text-[#1B2A3D]">모임 데이터 내보내기</h3>
            <p className="text-sm leading-relaxed text-[#4E6278]">
              현재 선택된 &ldquo;{activeTrip.name}&rdquo; 모임의 참여자, 환율, 공금, 모든 거래
              내역을 JSON 파일로 저장합니다.
            </p>
            <button
              type="button"
              onClick={handleExportJson}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#1D70A6] text-base font-bold text-white hover:bg-[#165A87]"
            >
              <Download className="h-4 w-4" />
              JSON 백업 파일 저장
            </button>
          </div>

          <div className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
            <h3 className="text-base font-bold text-[#1B2A3D]">JSON 파일에서 복원하기</h3>
            <p className="text-sm leading-relaxed text-[#4E6278]">
              백업해 둔 JSON 파일을 불러와 새 모임으로 복원하거나 덮어씁니다.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#CBE2F5] bg-[#EAF5FF] text-base font-bold text-[#1B2A3D] hover:bg-[#DCF0FF]"
            >
              <Upload className="h-4 w-4 text-[#145987]" />
              백업 JSON 파일 선택
            </button>

            {importError && (
              <p className="text-sm font-semibold text-[#B83268]">{importError}</p>
            )}
            {importSuccess && (
              <p className="text-sm font-semibold text-[#145987]">{importSuccess}</p>
            )}
          </div>

          <div className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-2.5">
            <h3 className="text-base font-bold text-[#1B2A3D]">예시 모임 체험</h3>
            <p className="text-sm leading-relaxed text-[#4E6278]">
              기능 테스트용 오사카 3박 4일 예시 모임을 다시 불러올 수 있습니다.
            </p>
            <button
              type="button"
              onClick={() => {
                onRestoreSampleTrip();
                onClose();
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] px-4 text-sm font-semibold text-[#A82A5D] hover:bg-[#FFE3EE]"
            >
              <RotateCcw className="h-4 w-4" />
              오사카 예시 모임 다시 추가
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
