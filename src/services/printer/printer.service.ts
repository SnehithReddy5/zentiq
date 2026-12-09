// @ts-nocheck
import { Platform } from 'react-native';

export class PrinterService {
  private client: any = null;
  private currentIp: string = '';
  private currentPort: number = 9100;
  private currentPrinterName: string = '';
  private currentPrinterType: 'LAN' | 'USB' = 'LAN';
  private targetQueues: Map<string, Promise<any>> = new Map();

  private isTransientPrintError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    if (!msg) return true;
    if (
      msg.includes('expo go') ||
      msg.includes('required') ||
      msg.includes('not running') ||
      msg.includes('could not open printer')
    ) {
      return false;
    }
    return (
      msg.includes('timeout') ||
      msg.includes('timed out') ||
      msg.includes('econnreset') ||
      msg.includes('econnrefused') ||
      msg.includes('epipe') ||
      msg.includes('etimedout') ||
      msg.includes('enetunreach') ||
      msg.includes('ehostunreach') ||
      msg.includes('socket') ||
      msg.includes('not connected') ||
      msg.includes('failed to fetch') ||
      msg.includes('http 5')
    );
  }

  /**
   * Serializes print jobs per printer target ("TYPE:TARGET:PORT").
   * Separate Kitchen and Billing printers print concurrently without delaying each other,
   * while concurrent jobs to the same physical printer never collide on TCP/USB.
   */
  enqueuePrintForTarget<T>(queueKey: string, task: () => Promise<T>): Promise<T> {
    const prev = this.targetQueues.get(queueKey) || Promise.resolve();
    const next = prev.then(task, task);
    const tail = next.catch(() => {});
    this.targetQueues.set(queueKey, tail);
    tail.finally(() => {
      if (this.targetQueues.get(queueKey) === tail) {
        this.targetQueues.delete(queueKey);
      }
    });
    return next;
  }

  /**
   * Backwards-compatible queue helper.
   */
  enqueuePrint<T>(task: () => Promise<T>): Promise<T> {
    return this.enqueuePrintForTarget('__default__', task);
  }

  /**
   * High-reliability unified printer dispatch (KOT, Bill, or Slip).
   * Safe for Android (native TCP socket), Windows (Electron / Print Bridge), and Web.
   * Serializes per printer target, retries up to 3 attempts on transient socket/Wi-Fi drops,
   * cleanly disconnects, and applies a 150ms hardware cooldown between jobs.
   */
  async printReceiptOrKOT(
    data: Uint8Array,
    target: string,
    port: number = 9100,
    printerType: 'LAN' | 'USB' = 'LAN'
  ): Promise<void> {
    const cleanTarget = (target || '').trim();
    if (!cleanTarget) {
      throw new Error('Printer target (IP address or Printer Name) is required');
    }
    const effectiveType: 'LAN' | 'USB' = printerType || (cleanTarget.includes('.') ? 'LAN' : 'USB');
    const effectivePort = Number(port) || 9100;
    const queueKey = `${effectiveType}:${cleanTarget}:${effectivePort}`;

    return this.enqueuePrintForTarget(queueKey, async () => {
      const maxAttempts = 3;
      let lastError: any = null;

      try {
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          try {
            await this.connect(cleanTarget, effectivePort, effectiveType);
            await this.print(data, {
              printerType: effectiveType,
              printerName: effectiveType === 'USB' ? cleanTarget : undefined,
              ip: effectiveType === 'LAN' ? cleanTarget : undefined,
              port: effectivePort,
            });
            return;
          } catch (err: any) {
            lastError = err;
            await this.disconnect();
            if (attempt >= maxAttempts || !this.isTransientPrintError(err)) {
              throw err;
            }
            // Brief backoff gives thermal printer NIC time to clear TIME_WAIT before retry
            const backoffMs = attempt === 1 ? 250 : 600;
            await new Promise((r) => setTimeout(r, backoffMs));
          } finally {
            await this.disconnect();
          }
        }
        throw lastError || new Error('Printer dispatch failed');
      } finally {
        // 150ms hardware cooldown to let printer firmware flush buffers & close socket cleanly
        await new Promise((r) => setTimeout(r, 150));
      }
    });
  }

  async getInstalledPrinters(): Promise<string[]> {
    if (Platform.OS === 'web') {
      try {
        const res = await fetch('http://127.0.0.1:9123/api/printers');
        const data = await res.json();
        return (data && Array.isArray(data.printers)) ? data.printers : [];
      } catch (_) {
        return [];
      }
    }
    return [];
  }

  connect(target: string, port: number = 9100, printerType?: 'LAN' | 'USB'): Promise<void> {
    const cleanTarget = (target || '').trim();
    if (!cleanTarget) {
      return Promise.reject(new Error('Printer target (IP address or Printer Name) is required'));
    }

    this.currentPrinterType = printerType || (cleanTarget.includes('.') ? 'LAN' : 'USB');
    if (this.currentPrinterType === 'USB') {
      this.currentPrinterName = cleanTarget;
    } else {
      this.currentIp = cleanTarget;
      this.currentPort = Number(port) || 9100;
    }

    // Web & Windows Electron environments
    if (Platform.OS === 'web') {
      return Promise.resolve();
    }

    // Safety guard: detect Expo Go before attempting native TCP socket
    const isExpoGo = (() => {
      try {
        const { NativeModules } = require('react-native');
        return !NativeModules || !NativeModules.TcpSockets;
      } catch (_) { return true; }
    })();
    if (isExpoGo) {
      return Promise.reject(
        new Error('Thermal printing over raw TCP sockets is not supported in Expo Go. Please build an APK.')
      );
    }

    // Native Mobile (Android & iOS) via react-native-tcp-socket
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (!settled) {
          settled = true;
          fn();
        }
      };

      try {
        let TcpSocket: any = null;
        try {
          const tcpModuleName = 'react-native-tcp-socket';
          const tcpModule = require(tcpModuleName);
          TcpSocket = tcpModule.default || tcpModule;
        } catch (reqErr: any) {
          return done(() => reject(
            new Error('Thermal printing over raw TCP sockets is not supported in Expo Go. Please build an APK.')
          ));
        }

        if (!TcpSocket || !TcpSocket.createConnection) {
          return done(() => reject(
            new Error('Thermal printing over raw TCP sockets is not supported in Expo Go. Please build an APK.')
          ));
        }

        const sock = TcpSocket.createConnection(
          { port: this.currentPort, host: this.currentIp },
          () => {
            try { sock.setNoDelay && sock.setNoDelay(true); } catch (_) {}
            done(() => resolve());
          }
        );
        this.client = sock;

        sock.setTimeout(5000);
        sock.on('error', (error: any) => {
          done(() => reject(error));
        });
        sock.on('timeout', () => {
          done(() => reject(new Error('Printer connection timeout (5s)')));
          this.disconnect();
        });
      } catch (error: any) {
        done(() => reject(error));
      }
    });
  }

  print(
    data: Uint8Array,
    overrideOptions?: { printerType?: 'LAN' | 'USB'; printerName?: string; ip?: string; port?: number }
  ): Promise<void> {
    const pType = overrideOptions?.printerType || this.currentPrinterType;
    const pName = overrideOptions?.printerName || this.currentPrinterName;
    const pIp = overrideOptions?.ip || this.currentIp;
    const pPort = overrideOptions?.port || this.currentPort;

    // 1. Windows / Web Bridge (Electron IPC or local HTTP /api/print proxy)
    if (Platform.OS === 'web') {
      const dataArray = Array.from(data);
      const electronBridge = typeof window !== 'undefined' ? (window as any).electronPrinter : null;

      if (electronBridge && typeof electronBridge.printRaw === 'function' && pType === 'LAN') {
        return electronBridge.printRaw(pIp, pPort, dataArray).then((res: any) => {
          if (res && res.success === false) {
            throw new Error(res.error || 'Failed to print on Windows');
          }
        });
      }

      const payload: any = {
        printerType: pType,
        data: dataArray,
      };
      if (pType === 'USB') {
        payload.printerName = pName;
      } else {
        payload.ip = pIp;
        payload.port = pPort;
      }

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const fetchTimer = controller ? setTimeout(() => controller.abort(), 10000) : null;

      return fetch('http://127.0.0.1:9123/api/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      })
        .then(async (res) => {
          if (fetchTimer) clearTimeout(fetchTimer);
          const resJson = await res.json().catch(() => ({}));
          if (!res.ok || (resJson && resJson.success === false)) {
            throw new Error(resJson.error || ('Printer server responded with HTTP ' + res.status));
          }
        })
        .catch((err) => {
          if (fetchTimer) clearTimeout(fetchTimer);
          if (err?.name === 'AbortError') {
            throw new Error('Printer bridge timed out after 10s');
          }
          if (err.message && (err.message.includes('Failed to fetch') || err.message.includes('NetworkError'))) {
            throw new Error('Thermal Print Bridge not running on this PC. Please run "npm run print-bridge".');
          }
          throw err;
        });
    }

    // 2. Native Mobile (Android & iOS)
    return new Promise((resolve, reject) => {
      const sock = this.client;
      if (!sock) {
        return reject(new Error('Printer is not connected'));
      }

      try {
        sock.write(data, undefined, (error: any) => {
          if (error) {
            reject(error);
          } else {
            // 100ms drain wait guarantees full KOT buffer flush before FIN/disconnect
            setTimeout(() => resolve(), 100);
          }
        });
      } catch (writeErr: any) {
        reject(writeErr);
      }
    });
  }

  disconnect(): Promise<void> {
    if (Platform.OS === 'web') {
      this.client = null;
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      if (!this.client) return resolve();
      const clientInstance = this.client;
      this.client = null;

      try {
        clientInstance.end();
        setTimeout(() => {
          try { clientInstance.destroy(); } catch (_) {}
          resolve();
        }, 40);
      } catch (_) {
        try { clientInstance.destroy(); } catch (__) {}
        resolve();
      }
    });
  }
}

export const printerService = new PrinterService();
