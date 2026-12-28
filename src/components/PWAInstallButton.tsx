import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  MonitorDown,
  Share,
  Smartphone,
  X,
  Info,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { APP_NAME, APP_VERSION } from '../lib/appVersion';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'auth';
}

const DISMISS_KEY = 'bcas_pwa_mobile_banner_dismissed_v1';

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isMacSafari, isInIframe, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  if (variant === 'sidebar') {
    if (isInstalled) {
      return (
        <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-white/6 border border-white/10">
          <img
            src="/pwa-192x192.png"
            alt={APP_NAME}
            className="w-7 h-7 rounded-md shrink-0 object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-white leading-tight truncate flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>App Installed</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
              Version v{APP_VERSION}
            </div>
          </div>
        </div>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/25 text-left transition-colors group"
        >
          <img
            src="/pwa-192x192.png"
            alt={APP_NAME}
            className="w-8 h-8 rounded-md shrink-0 object-cover ring-1 ring-white/20"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white leading-tight flex items-center gap-1">
              <Download className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="truncate">Install App</span>
            </div>
            <div className="text-[10px] text-sky-200/80 font-mono mt-0.5">
              Desktop &amp; Mobile · v{APP_VERSION}
            </div>
          </div>
        </button>

        {showGuide && (
          <InstallGuideModal
            isIOS={isIOS}
            isAndroid={isAndroid}
            isMacSafari={isMacSafari}
            isInIframe={isInIframe}
            isInstallable={isInstallable}
            onInstall={() => void install()}
            onClose={() => setShowGuide(false)}
          />
        )}
      </>
    );
  }

  if (isInstalled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          variant === 'auth'
            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1e3a5f] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#1e3a5f] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0'
        }
        title={`Install ${APP_NAME} v${APP_VERSION}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showGuide && (
        <InstallGuideModal
          isIOS={isIOS}
          isAndroid={isAndroid}
          isMacSafari={isMacSafari}
          isInIframe={isInIframe}
          isInstallable={isInstallable}
          onInstall={() => void install()}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

/**
 * Prominent mobile/phone install prompt bar shown on phones & small tablets
 * until the app is installed or dismissed for the current session.
 */
export function MobileInstallBanner() {
  const { isInstallable, isInstalled, isIOS, isAndroid, isMacSafari, isInIframe, install } =
    usePWAInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const handleInstall = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <>
      <div
        role="region"
        aria-label="Install app prompt"
        className="md:hidden fixed bottom-3 inset-x-3 z-[65] rounded-2xl bg-[#112238] text-white border border-sky-400/30 shadow-2xl px-3.5 py-3 flex items-center gap-3"
      >
        <img
          src="/pwa-192x192.png"
          alt={APP_NAME}
          className="w-11 h-11 rounded-xl shrink-0 ring-1 ring-white/20 object-cover"
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold leading-tight truncate">
            Install {APP_NAME.replace('Campus ', '')}
          </div>
          <div className="text-[11px] text-sky-200 leading-tight mt-0.5 truncate">
            {isInstallable
              ? `Tap Install to download · v${APP_VERSION}`
              : `Add to your home screen · v${APP_VERSION}`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleInstall()}
          className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 active:bg-sky-600 text-white text-xs font-extrabold whitespace-nowrap shadow-sm transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="shrink-0 p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10"
          aria-label="Dismiss install banner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showGuide && (
        <InstallGuideModal
          isIOS={isIOS}
          isAndroid={isAndroid}
          isMacSafari={isMacSafari}
          isInIframe={isInIframe}
          isInstallable={isInstallable}
          onInstall={() => void install()}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

interface InstallGuideModalProps {
  isIOS: boolean;
  isAndroid: boolean;
  isMacSafari: boolean;
  isInIframe: boolean;
  isInstallable: boolean;
  onInstall: () => void;
  onClose: () => void;
}

function InstallGuideModal({
  isIOS,
  isAndroid,
  isMacSafari,
  isInIframe,
  isInstallable,
  onInstall,
  onClose,
}: InstallGuideModalProps) {
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-left"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
      >
        <div className="bg-[#112238] px-5 sm:px-6 py-4 sm:py-5 flex items-center gap-3.5 text-white">
          <img
            src="/pwa-192x192.png"
            alt={APP_NAME}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl shrink-0 ring-2 ring-white/20 object-cover shadow-md"
          />
          <div className="min-w-0 flex-1">
            <h3 id="pwa-install-title" className="text-base font-bold leading-snug">
              {APP_NAME}
            </h3>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/15 text-sky-200">
                v{APP_VERSION}
              </span>
              <span className="text-xs text-slate-300">Mobile &amp; Desktop App</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close install instructions"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            Install <strong>{APP_NAME}</strong> on your phone or computer to open it like a native app right from your Home Screen or Desktop — with fast loading and offline support.
          </p>

          {isInIframe && !isInstallable && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                You are viewing this app inside an embedded preview frame. Open the app URL directly in Chrome, Edge, or Safari to enable one-tap installation.
              </span>
            </div>
          )}

          {isIOS ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm text-slate-700">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Smartphone className="w-4 h-4 text-[#1e3a5f]" />
                <span>Install on iPhone / iPad (Safari)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <li>
                  Tap the <strong className="text-slate-800 inline-flex items-center gap-1"><Share className="w-3 h-3" /> Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-slate-800">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-slate-800">Add</strong> in the top-right corner.
                </li>
              </ol>
            </div>
          ) : isAndroid ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm text-slate-700">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Smartphone className="w-4 h-4 text-[#1e3a5f]" />
                <span>Install on Android Phone (Chrome / Edge)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 leading-relaxed">
                <li>
                  Tap the menu button (<strong className="text-slate-800">⋮</strong>) in the top-right corner of Chrome.
                </li>
                <li>
                  Tap <strong className="text-slate-800">Install app</strong> or <strong className="text-slate-800">Add to Home screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-slate-800">Install</strong> — the app icon will download to your phone automatically.
                </li>
              </ol>
            </div>
          ) : isMacSafari ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm text-slate-700">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <MonitorDown className="w-4 h-4 text-[#1e3a5f]" />
                <span>Install on macOS (Safari)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600">
                <li>
                  Click <strong className="text-slate-800">File</strong> in the top menu bar.
                </li>
                <li>
                  Choose <strong className="text-slate-800">Add to Dock…</strong>.
                </li>
                <li>
                  Confirm by clicking <strong className="text-slate-800">Add</strong>.
                </li>
              </ol>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm text-slate-700">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <MonitorDown className="w-4 h-4 text-[#1e3a5f]" />
                <span>Install on Windows / Mac Desktop (Chrome or Edge)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600">
                <li>
                  Click the <strong className="text-slate-800">Install icon</strong> (monitor with arrow) on the right side of the browser address bar.
                </li>
                <li>
                  Or open the browser menu (<strong className="text-slate-800">⋮</strong> / <strong className="text-slate-800">⋯</strong>) → <strong className="text-slate-800">Apps</strong> → <strong className="text-slate-800">Install {APP_NAME}</strong>.
                </li>
                <li>
                  Click <strong className="text-slate-800">Install</strong> to add the app icon to your desktop and taskbar.
                </li>
              </ol>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-400 font-mono">
              Release v{APP_VERSION}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Close
              </button>
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => {
                    onInstall();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a5f] hover:bg-[#162d4b] rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Install Now</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
