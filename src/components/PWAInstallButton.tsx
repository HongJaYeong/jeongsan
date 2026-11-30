import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#CBE2F5] bg-white px-3 py-1.5 text-sm font-semibold text-[#1B2A3D] transition-colors hover:bg-[#EAF5FF] whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4 text-[#1D70A6]" />
        앱 설치
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#CBE2F5] bg-white px-3 py-1.5 text-sm font-semibold text-[#1B2A3D] transition-colors hover:bg-[#EAF5FF] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4 text-[#1D70A6]" />
          홈 화면 추가
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl border border-[#CBE2F5] bg-white p-6 shadow-xl">
              <h3 className="text-lg font-bold text-[#1B2A3D]">
                iPhone / iPad 홈 화면에 추가
              </h3>
              <p className="mt-3 text-base leading-relaxed text-[#4E6278]">
                1. Safari 하단의 <strong>공유</strong> 버튼을 탭하세요.
                <br />
                2. 아래로 스크롤해 <strong>홈 화면에 추가</strong>를 선택하세요.
                <br />
                3. 오프라인 상태에서도 기록 조회와 정산 계산이 가능합니다.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[48px] rounded-xl bg-[#1D70A6] py-2.5 text-base font-bold text-white hover:bg-[#165A87]"
              >
                확인
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
