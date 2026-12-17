// ============================================================================
// Multi-Engine Thermal Receipt Print Helper (Web Bluetooth BLE, RawBT Classic BT,
// Web Serial USB/SPP, and System Print) for The Shangri-La POS
// ============================================================================

export type PrinterConnectionMode = 'ble' | 'rawbt' | 'serial' | 'system';
export type BleSpeedProfile = 'safe' | 'balanced' | 'fast';

export interface BlePrintSegment {
  bytes: Uint8Array;
  pauseAfterMs?: number;
}

export const BT_PRINTER_SERVICES: string[] = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Standard BLE ESC/POS Printer
  '0000ff00-0000-1000-8000-00805f9b34fb', // Xprinter / Gprinter / Generic Thermal
  '0000fff0-0000-1000-8000-00805f9b34fb', // MTP / RPP / Gprinter BLE
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC / Microchip Transparent UART
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Star / Rongta / Generic POS
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / CC2541 BLE Serial
  '0000fee0-0000-1000-8000-00805f9b34fb', // Xiaomi / Generic Serial
  '0000fee1-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb', // WeChat / POS BLE
  '0000ae00-0000-1000-8000-00805f9b34fb', // JieLi Printer BLE
  '0000ae30-0000-1000-8000-00805f9b34fb', // JieLi / PT / Jolimark BLE
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART Service
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f', // Caysn / ESC-POS BLE
  '00001101-0000-1000-8000-00805f9b34fb', // Serial Port Profile UUID
];

const PREFERRED_SERVICE_PREFIXES = [
  '000018f0',
  '49535343',
  'e7810a71',
  '0000ff00',
  '0000fff0',
  '0000ffe0',
  '0000ae30',
  '0000ae00',
  'bef8d6c9',
  '6e400001',
];

export const BT_PRINTER_SCAN_FILTERS = [
  { services: ['000018f0-0000-1000-8000-00805f9b34fb'] },
  { services: ['49535343-fe7d-4ae5-8fa9-9fafd205e455'] },
  { services: ['e7810a71-73ae-499d-8c15-faa9aef0c3f2'] },
  { services: ['0000ff00-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000fff0-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000ffe0-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000ae30-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000ae00-0000-1000-8000-00805f9b34fb'] },
  { services: ['bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'] },
  { namePrefix: 'Bluetooth' },
  { namePrefix: 'bluetooth' },
  { namePrefix: 'BlueTooth' },
  { namePrefix: 'Printer' },
  { namePrefix: 'printer' },
  { namePrefix: 'PRINTER' },
  { namePrefix: 'XP' },
  { namePrefix: 'Xp' },
  { namePrefix: 'GP' },
  { namePrefix: 'Gp' },
  { namePrefix: 'PT' },
  { namePrefix: 'RPP' },
  { namePrefix: 'MTP' },
  { namePrefix: 'MPT' },
  { namePrefix: 'ZJ-' },
  { namePrefix: 'POS' },
  { namePrefix: 'BT' },
  { namePrefix: 'HPRT' },
  { namePrefix: 'Inner' },
  { namePrefix: 'Sunmi' },
  { namePrefix: 'TM-' },
  { namePrefix: 'Star' },
  { namePrefix: 'BTP' },
  { namePrefix: 'Xprinter' },
  { namePrefix: 'Gprinter' },
  { namePrefix: 'GOOJPRT' },
  { namePrefix: 'Goojprt' },
];

export interface WebBluetoothEnvironmentInfo {
  supported: boolean;
  available: boolean | null;
  isAndroid: boolean;
  isIOS: boolean;
  isSecureContext: boolean;
  supportsSerial: boolean;
  supportsGetDevices: boolean;
  summaryText: string;
}

export const checkWebBluetoothEnvironment = async (): Promise<WebBluetoothEnvironmentInfo> => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroid = /Android/i.test(ua);
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
  const bt = typeof navigator !== 'undefined' ? (navigator as any).bluetooth : undefined;
  const supported = Boolean(bt && typeof bt.requestDevice === 'function');
  const supportsSerial =
    typeof navigator !== 'undefined' && Boolean((navigator as any).serial?.requestPort);
  const supportsGetDevices = Boolean(bt && typeof bt.getDevices === 'function');

  let available: boolean | null = null;
  if (supported && typeof bt.getAvailability === 'function') {
    try {
      available = await Promise.race<boolean>([
        bt.getAvailability(),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1200)),
      ]);
    } catch {
      available = null;
    }
  }

  let summaryText = 'Chrome BLE Ready';
  if (!isSecureContext) {
    summaryText = 'HTTPS ချိတ်ဆက်မှု လိုအပ်သည်';
  } else if (isIOS) {
    summaryText = 'iPhone/iPad Safari တွင် Chrome Web Bluetooth မပါဝင်ပါ — System Print သုံးပါ';
  } else if (!supported) {
    summaryText = 'ဤ Browser တွင် Web Bluetooth မရရှိပါ — Chrome ဖြင့်ဖွင့်ပါ သို့မဟုတ် RawBT/Print သုံးပါ';
  } else if (available === false) {
    summaryText = 'ဖုန်း/Tablet Bluetooth ပိတ်နေပါသည် (သို့) Chrome Permission မပေးရသေးပါ';
  } else if (isAndroid) {
    summaryText = 'Android Chrome BLE (Location နှင့် Nearby Devices ဖွင့်ထားရန် လိုအပ်သည်)';
  }

  return {
    supported,
    available,
    isAndroid,
    isIOS,
    isSecureContext,
    supportsSerial,
    supportsGetDevices,
    summaryText,
  };
};

export const findBestWritableCharacteristic = async (device: any): Promise<any> => {
  const connectAndDiscover = async () => {
    if (!device?.gatt) {
      throw new Error('GATT server not available on this Bluetooth device.');
    }

    if (!device.gatt.connected) {
      try {
        await device.gatt.connect();
      } catch (firstErr) {
        // Brief pause & 1 clean retry on Android GATT status 133 transient error
        await new Promise((r) => setTimeout(r, 380));
        await device.gatt.connect();
        if (!device.gatt.connected) throw firstErr;
      }
    }

    const services = await device.gatt.getPrimaryServices();
    if (!services || services.length === 0) {
      throw new Error('No writable printer services discovered on device.');
    }

    // Rank known thermal printer services first before generic vendor services
    const sortedServices = [...services].sort((a: any, b: any) => {
      const uuidA = String(a.uuid || '').toLowerCase();
      const uuidB = String(b.uuid || '').toLowerCase();
      const idxA = PREFERRED_SERVICE_PREFIXES.findIndex((p) => uuidA.startsWith(p));
      const idxB = PREFERRED_SERVICE_PREFIXES.findIndex((p) => uuidB.startsWith(p));
      const scoreA = idxA === -1 ? 999 : idxA;
      const scoreB = idxB === -1 ? 999 : idxB;
      return scoreA - scoreB;
    });

    let fallbackNoRespChar: any = null;

    for (const service of sortedServices) {
      try {
        const characteristics = await service.getCharacteristics();
        // Prefer GATT `write` (with response ACK) so portable printers don't overflow their 2KB buffer.
        for (const char of characteristics) {
          if (char?.properties?.write) {
            return char;
          }
          if (char?.properties?.writeWithoutResponse && !fallbackNoRespChar) {
            fallbackNoRespChar = char;
          }
        }
      } catch {
        // Skip unreadable services safely
      }
    }

    if (fallbackNoRespChar) return fallbackNoRespChar;
    throw new Error('Printer write channel not found.');
  };

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Bluetooth connection timed out.')), 8500)
  );

  return Promise.race([connectAndDiscover(), timeoutPromise]);
};

export const sendEscPosBleStream = async (
  writeChar: any,
  device: any,
  segments: BlePrintSegment[],
  speedProfile: BleSpeedProfile = 'safe',
  onProgress?: (percent: number) => void
): Promise<void> => {
  const totalBytes = segments.reduce((sum, s) => sum + s.bytes.length, 0) || 1;
  let sentBytes = 0;

  // Safe mode uses 20-byte MTU chunks (~900 bytes/sec, matching 9600-baud portable printer UART!)
  let activeChunkSize = speedProfile === 'fast' ? 80 : 20;
  const interChunkMs = speedProfile === 'safe' ? 20 : speedProfile === 'balanced' ? 10 : 4;
  const drainEveryBytes = speedProfile === 'safe' ? 360 : speedProfile === 'balanced' ? 600 : 1200;
  const drainPauseMs = speedProfile === 'safe' ? 75 : speedProfile === 'balanced' ? 35 : 8;

  const canWriteWithResp = Boolean(writeChar?.properties?.write);
  const canWriteWithoutResp = Boolean(writeChar?.properties?.writeWithoutResponse);
  let preferWithResponse = canWriteWithResp;

  const writeSlice = async (slice: Uint8Array) => {
    if (device && device.gatt && !device.gatt.connected) {
      throw new Error('Bluetooth Printer ချိတ်ဆက်မှု ပြတ်တောက်သွားပါသည်။');
    }

    const executeWrite = (dataChunk: Uint8Array, useResp: boolean) => {
      const op =
        useResp && typeof writeChar.writeValueWithResponse === 'function'
          ? writeChar.writeValueWithResponse(dataChunk)
          : useResp && typeof writeChar.writeValue === 'function'
          ? writeChar.writeValue(dataChunk)
          : typeof writeChar.writeValueWithoutResponse === 'function'
          ? writeChar.writeValueWithoutResponse(dataChunk)
          : writeChar.writeValue(dataChunk);

      return Promise.race([
        op,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Printer BLE write timeout')), 3000)
        ),
      ]);
    };

    try {
      await executeWrite(slice, preferWithResponse);
    } catch (firstErr) {
      // Fall back cleanly between writeWithResponse <-> writeWithoutResponse or shrink oversized chunk to 20B
      if (preferWithResponse && canWriteWithoutResp) {
        preferWithResponse = false;
        activeChunkSize = 20;
        for (let k = 0; k < slice.length; k += 20) {
          await executeWrite(slice.subarray(k, k + 20), false);
          await new Promise((r) => setTimeout(r, 22));
        }
        return;
      }
      if (slice.length > 20) {
        activeChunkSize = 20;
        for (let k = 0; k < slice.length; k += 20) {
          await executeWrite(slice.subarray(k, k + 20), preferWithResponse);
          await new Promise((r) => setTimeout(r, 22));
        }
        return;
      }
      throw firstErr;
    }
  };

  let bytesSinceDrain = 0;

  for (const seg of segments) {
    const data = seg.bytes;
    let offset = 0;
    while (offset < data.length) {
      const end = Math.min(data.length, offset + activeChunkSize);
      const slice = data.subarray(offset, end);
      await writeSlice(slice);

      offset = end;
      sentBytes += slice.length;
      bytesSinceDrain += slice.length;

      if (onProgress) {
        onProgress(Math.min(99, Math.round((sentBytes / totalBytes) * 100)));
      }

      if (bytesSinceDrain >= drainEveryBytes) {
        bytesSinceDrain = 0;
        await new Promise((r) => setTimeout(r, drainPauseMs));
      } else if (interChunkMs > 0) {
        await new Promise((r) => setTimeout(r, interChunkMs));
      }
    }

    if (seg.pauseAfterMs && seg.pauseAfterMs > 0) {
      bytesSinceDrain = 0;
      await new Promise((r) => setTimeout(r, seg.pauseAfterMs));
    }
  }

  if (onProgress) onProgress(100);
};

export const uint8ArrayToBase64 = (bytes: Uint8Array): string => {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + CHUNK_SIZE);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
};

export const sendEscPosViaRawBt = (dataBytes: Uint8Array): { ok: boolean; error?: string } => {
  try {
    const b64 = uint8ArrayToBase64(dataBytes);
    const uri = `rawbt:base64,${b64}`;
    const anchor = document.createElement('a');
    anchor.href = uri;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      try {
        document.body.removeChild(anchor);
      } catch {}
    }, 300);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'RawBT App ကို ဖွင့်၍မရပါ။' };
  }
};

export const sendEscPosViaWebSerial = async (
  dataBytes: Uint8Array,
  existingPort?: any,
  baudRate: number = 9600
): Promise<{ ok: boolean; port?: any; error?: string }> => {
  const serial = (navigator as any)?.serial;
  if (!serial || typeof serial.requestPort !== 'function') {
    return { ok: false, error: 'ဤ Browser တွင် Web Serial (USB/SPP) မရရှိပါ။' };
  }

  let port = existingPort;
  try {
    if (!port) {
      try {
        port = await serial.requestPort({
          allowedBluetoothServiceClassIds: ['00001101-0000-1000-8000-00805f9b34fb'],
        });
      } catch (filterErr: any) {
        if (filterErr?.name === 'NotFoundError') {
          return { ok: false, error: 'Printer ရွေးချယ်မှုကို ပယ်ဖျက်လိုက်ပါသည်။' };
        }
        port = await serial.requestPort();
      }
    }

    if (!port.readable && !port.writable) {
      await port.open({ baudRate });
    }

    const writer = port.writable.getWriter();
    try {
      const CHUNK = 512;
      for (let i = 0; i < dataBytes.length; i += CHUNK) {
        await writer.write(dataBytes.slice(i, i + CHUNK));
      }
    } finally {
      writer.releaseLock();
    }

    return { ok: true, port };
  } catch (err: any) {
    return {
      ok: false,
      port,
      error: err?.message || 'USB / Serial Printer ချိတ်ဆက်မှု မအောင်မြင်ပါ။',
    };
  }
};

export const triggerSystemReceiptPrint = (paperWidth: '58mm' | '80mm') => {
  try {
    document.documentElement.style.setProperty(
      '--print-paper-width',
      paperWidth === '80mm' ? '76mm' : '56mm'
    );
    window.print();
  } catch (err) {
    console.warn('System print failed:', err);
  }
};
