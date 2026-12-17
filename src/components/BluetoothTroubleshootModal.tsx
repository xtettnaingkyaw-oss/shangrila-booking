import React from 'react';
import {
  Bluetooth,
  Printer,
  X,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Usb,
  Smartphone,
  MapPin,
  Search,
} from 'lucide-react';
import type {
  PrinterConnectionMode,
  BleSpeedProfile,
  WebBluetoothEnvironmentInfo,
} from '../utils/thermalPrint';

interface BluetoothTroubleshootModalProps {
  open: boolean;
  onClose: () => void;
  envInfo: WebBluetoothEnvironmentInfo | null;
  connectedPrinterName: string;
  savedPrinterName: string;
  activeMode: PrinterConnectionMode;
  speedProfile: BleSpeedProfile;
  showLogo: boolean;
  isBusy: boolean;
  printProgress: number | null;
  lastError: string | null;
  hasReceiptToPrint: boolean;
  onSelectMode: (mode: PrinterConnectionMode) => void;
  onSelectSpeedProfile: (profile: BleSpeedProfile) => void;
  onToggleLogo: (show: boolean) => void;
  onReconnectSaved: () => void;
  onScanSmartBle: () => void;
  onScanAllBle: () => void;
  onPrintTextOnly: () => void;
  onPrintViaRawBt: () => void;
  onPrintViaSerial: () => void;
  onPrintViaSystem: () => void;
}

export const BluetoothTroubleshootModal: React.FC<BluetoothTroubleshootModalProps> = ({
  open,
  onClose,
  envInfo,
  connectedPrinterName,
  savedPrinterName,
  activeMode,
  speedProfile,
  showLogo,
  isBusy,
  printProgress,
  lastError,
  hasReceiptToPrint,
  onSelectMode,
  onSelectSpeedProfile,
  onToggleLogo,
  onReconnectSaved,
  onScanSmartBle,
  onScanAllBle,
  onPrintTextOnly,
  onPrintViaRawBt,
  onPrintViaSerial,
  onPrintViaSystem,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[260] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bt-troubleshoot-title"
    >
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl border border-gray-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-[#123524] px-4 sm:px-5 py-4 text-white flex items-start justify-between gap-3 border-b border-[#D4AF37]/30">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-stone-300">
              <span className="text-[#D4AF37] font-bold">Thermal Printer Hub</span>
              <span aria-hidden="true">·</span>
              <span className={connectedPrinterName ? 'text-emerald-300' : 'text-amber-200'}>
                {connectedPrinterName ? `Connected: ${connectedPrinterName}` : 'Not Connected'}
              </span>
            </div>
            <h3
              id="bt-troubleshoot-title"
              className="text-base font-extrabold text-[#D4AF37] mt-1 flex items-center gap-2"
            >
              <Bluetooth className="w-4 h-4 shrink-0" />
              <span>Bluetooth Printer ချိတ်ဆက်မှု နှင့် ဖြေရှင်းနည်း</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition"
            aria-label="Close printer troubleshooter"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Live Status / Last Error Banner */}
          {lastError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex items-start gap-2.5 leading-relaxed">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Bluetooth ချိတ်ဆက်မှု အခြေအနေ</div>
                <div className="text-amber-900 mt-0.5">{lastError}</div>
              </div>
            </div>
          )}

          {envInfo && (
            <div className="text-[11px] text-gray-600 bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-bold text-[#123524]">Device Check:</span>
              <span>{envInfo.summaryText}</span>
            </div>
          )}

          {/* Section 1: Instant Print & Mid-Print Disconnect Fix */}
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold text-[#123524]">
              ၁။ ထိပ်ပိုင်း Logo လေးပဲထွက်ပြီး ပြုတ်ကျခြင်း / Scanning ရပ်ခြင်း ဖြေရှင်းရန်
            </div>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              58mm Bluetooth Printer အသေးများတွင် တရစ်ချင်းမထွက်စေရန် <strong>Header Logo (အပိုင်း ၁) နှင့် Voucher စာသား (အပိုင်း ၂)</strong> ဟူ၍ ၂ ပိုင်းတည်းခွဲပြီး တန်းထွက်အောင် ပြင်ဆင်ထားပါသည်။ Battery အားနည်းနေလျှင် အောက်ပါခလုတ်များဖြင့်လည်း ချက်ချင်းထုတ်နိုင်ပါသည်:
            </p>

            {hasReceiptToPrint && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onPrintTextOnly}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>
                  {isBusy && printProgress !== null
                    ? `Printing... ${printProgress}%`
                    : 'Logo မပါဘဲ Text သီးသန့် ချက်ချင်းထုတ်မည် (100% မပြုတ်ပါ)'}
                </span>
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onPrintViaRawBt}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#123524] hover:bg-[#1a4a32] text-[#D4AF37] text-xs font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>
                  {hasReceiptToPrint ? 'Classic BT (RawBT) ဖြင့်ထုတ်မည်' : 'RawBT Mode သုံးမည်'}
                </span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onPrintViaSystem}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-[#123524] border border-gray-300 text-xs font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>System Print / PDF ထုတ်မည်</span>
              </button>
            </div>

            {envInfo?.supportsSerial && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onPrintViaSerial}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-800 border border-gray-200 text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                <Usb className="w-4 h-4 shrink-0" />
                <span>USB / Serial Thermal Printer ချိတ်ပြီးထုတ်မည်</span>
              </button>
            )}
          </div>

          {/* Section 2: BLE Speed & Logo Stability Tuning */}
          <div className="pt-3 border-t border-gray-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[#123524]">
                ၂။ BLE Data ပို့နှုန်း နှင့် Logo Stability ချိန်ညှိရန်
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLogo}
                  onChange={(e) => onToggleLogo(e.target.checked)}
                  className="w-4 h-4 accent-[#123524]"
                />
                <span>Logo ထည့်ထုတ်မည်</span>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'safe', label: 'Safe 58mm', hint: '20B မပြုတ်စေရ' },
                  { id: 'balanced', label: 'Balanced', hint: 'ပုံမှန်မြန်' },
                  { id: 'fast', label: 'Fast 80mm', hint: 'AC မြန်နှုန်း' },
                ] as const
              ).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => onSelectSpeedProfile(sp.id)}
                  className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-center transition flex flex-col items-center justify-center ${
                    speedProfile === sp.id
                      ? 'bg-[#123524] text-[#D4AF37] border-[#123524]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <span className="text-[11px] font-extrabold">{sp.label}</span>
                  <span className={`text-[9px] ${speedProfile === sp.id ? 'text-stone-200' : 'text-gray-500'}`}>
                    {sp.hint}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Section 3: Chrome Direct BLE Scan Actions */}
          <div className="pt-3 border-t border-gray-200 space-y-2.5">
            <div className="text-xs font-extrabold text-[#123524]">
              ၃။ Chrome Web Bluetooth (BLE) ဖြင့် ပြန်ရှာ / ပြန်ချိတ်ရန်
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {savedPrinterName && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onReconnectSaved}
                  className="sm:col-span-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>သိမ်းထားသော Printer ပြန်ချိတ်မည် ({savedPrinterName})</span>
                </button>
              )}

              <button
                type="button"
                disabled={isBusy || !envInfo?.supported}
                onClick={onScanSmartBle}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-[#123524] border border-[#D4AF37]/60 text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Printer Filter ဖြင့်ရှာမည်</span>
              </button>

              <button
                type="button"
                disabled={isBusy || !envInfo?.supported}
                onClick={onScanAllBle}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 text-xs font-bold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <Bluetooth className="w-3.5 h-3.5 shrink-0" />
                <span>BLE Device အားလုံးရှာမည်</span>
              </button>
            </div>
          </div>

          {/* Section 4: Default Print Mode Selector */}
          <div className="pt-3 border-t border-gray-200 space-y-2">
            <div className="text-xs font-extrabold text-[#123524]">
              Default ဘောင်ချာထုတ်စနစ် ရွေးချယ်ရန်
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'ble', label: 'Chrome BLE' },
                  { id: 'rawbt', label: 'RawBT App' },
                  { id: 'serial', label: 'USB/Serial' },
                  { id: 'system', label: 'System Print' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMode(m.id)}
                  className={`min-h-[40px] px-2 py-1.5 rounded-lg text-[11px] font-bold border transition flex items-center justify-center gap-1 whitespace-nowrap ${
                    activeMode === m.id
                      ? 'bg-[#123524] text-[#D4AF37] border-[#123524]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {activeMode === m.id && <CheckCircle className="w-3 h-3 shrink-0" />}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Section 5: Android Location & Permission Checklist */}
          <div className="pt-3 border-t border-gray-200 space-y-1.5 text-[11px] text-gray-600 leading-relaxed">
            <div className="font-extrabold text-[#123524] flex items-center gap-1.5 text-xs">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>Android Chrome တွင် ချိတ်ဆက်မှု တည်ငြိမ်စေရန်</span>
            </div>
            <ol className="list-decimal pl-4 space-y-1">
              <li>
                ဖုန်း/Tablet ၏ <strong>Location (GPS)</strong> ကို ဖွင့်ထားပါ (Location ပိတ်ထားလျှင် Android Chrome BLE သည် Scanning မှာပဲ ရပ်နေပါမည်)။
              </li>
              <li>
                Settings → Apps → <strong>Chrome</strong> → Permissions ထဲတွင် <strong>Nearby devices</strong> နှင့် <strong>Location</strong> ကို <strong>Allow</strong> ပေးပါ။
              </li>
              <li>
                ဘောင်ချာထိပ်ပိုင်း Logo ထွက်ပြီး ပြုတ်ကျနေပါက Printer အား <strong>Battery အပြည့်သွင်း</strong> ထားပါ သို့မဟုတ် အပေါ်မှ <strong>RawBT App / Text သီးသန့်</strong> ဖြင့် ထုတ်ပါ။
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
