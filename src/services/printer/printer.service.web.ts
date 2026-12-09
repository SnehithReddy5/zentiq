export class PrinterService {
  private currentIp: string = '';
  private currentPort: number = 9100;
  private currentPrinterName: string = '';
  private currentPrinterType: 'LAN' | 'USB' = 'LAN';
  private targetQueues: Map<string, Promise<any>> = new Map();

  private isTransientPrintError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    if (!msg) return true;
    if (msg.includes('required') || msg.includes('not running') || msg.includes('could not open printer')) {
      return false;
    }
    return (
      msg.includes('timeout') ||
      msg.includes('timed out') ||
      msg.includes('econnreset') ||
      msg.includes('econnrefused') ||
      msg.includes('epipe') ||
      msg.includes('etimedout') ||
      msg.includes('socket') ||
      msg.includes('http 5')
    );
  }

  /**
   * Serializes print jobs per printer target ("TYPE:TARGET:PORT").
   * Prevents concurrent socket/USB conflicts on the same device while allowing
   * separate Kitchen and Billing printers to run independently.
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

  enqueuePrint<T>(task: () => Promise<T>): Promise<T> {
    return this.enqueuePrintForTarget('__default__', task);
  }

  /**
   * High-reliability unified printer dispatch (KOT, Bill, or Slip) for Web & Desktop.
   * Serializes per printer target, retries transient TCP failures up to 3 times, and cools down cleanly.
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
            const backoffMs = attempt === 1 ? 250 : 600;
            await new Promise((r) => setTimeout(r, backoffMs));
          } finally {
            await this.disconnect();
          }
        }
        throw lastError || new Error('Printer dispatch failed');
      } finally {
        await new Promise((r) => setTimeout(r, 150));
      }
    });
  }

  async connect(target: string, port: number = 9100, printerType?: 'LAN' | 'USB'): Promise<void> {
    const cleanTarget = (target || '').trim();
    if (!cleanTarget) {
      throw new Error('Printer target (IP address or Printer Name) is required');
    }

    this.currentPrinterType = printerType || (cleanTarget.includes('.') ? 'LAN' : 'USB');
    if (this.currentPrinterType === 'USB') {
      this.currentPrinterName = cleanTarget;
    } else {
      this.currentIp = cleanTarget;
      this.currentPort = Number(port) || 9100;
    }
  }

  async getInstalledPrinters(): Promise<string[]> {
    try {
      const res = await fetch('http://127.0.0.1:9123/api/printers');
      const data = await res.json();
      return (data && Array.isArray(data.printers)) ? data.printers : [];
    } catch (_) {
      return [];
    }
  }

  async print(
    data: Uint8Array,
    overrideOptions?: { printerType?: 'LAN' | 'USB'; printerName?: string; ip?: string; port?: number }
  ): Promise<void> {
    const dataArray = Array.from(data);
    const pType = overrideOptions?.printerType || this.currentPrinterType;
    const pName = overrideOptions?.printerName || this.currentPrinterName;
    const pIp = overrideOptions?.ip || this.currentIp;
    const pPort = overrideOptions?.port || this.currentPort;

    // 1. If running inside Electron desktop app with IPC for LAN
    const electronBridge = typeof window !== 'undefined' ? (window as any).electronPrinter : null;
    if (electronBridge && typeof electronBridge.printRaw === 'function' && pType === 'LAN') {
      const res = await electronBridge.printRaw(pIp, pPort, dataArray);
      if (res && res.success === false) {
        throw new Error(res.error || 'Electron thermal printer dispatch failed');
      }
      return;
    }

    // 2. Dispatch to Zentiq Local Print Bridge (port 9123)
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fetchTimer = controller ? setTimeout(() => controller.abort(), 10000) : null;

    try {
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

      const response = await fetch('http://127.0.0.1:9123/api/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (fetchTimer) clearTimeout(fetchTimer);

      const resJson = await response.json().catch(() => ({}));
      if (!response.ok || (resJson && resJson.success === false)) {
        throw new Error(resJson.error || ('Printer bridge error (HTTP ' + response.status + ')'));
      }
      return;
    } catch (bridgeErr: any) {
      if (fetchTimer) clearTimeout(fetchTimer);
      if (bridgeErr?.name === 'AbortError') {
        throw new Error('Printer bridge timed out after 10s');
      }
      if (bridgeErr.message && (bridgeErr.message.includes('Failed to fetch') || bridgeErr.message.includes('NetworkError'))) {
        throw new Error(
          'Thermal Print Bridge not running on this PC. Please run: "npm run print-bridge" in terminal to enable Windows USB / LAN printing.'
        );
      }
      throw bridgeErr;
    }
  }

  async disconnect(): Promise<void> {}
}

export const printerService = new PrinterService();
