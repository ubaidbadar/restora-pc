import { printTarget, syncedCalibration } from './printer_calibration';
import axios from 'axios';
import { invoke } from '@tauri-apps/api/core';
import api from '../config/api';
import apiOrigin from '../constants/api_origin';
import useAuthStore from '../store/auth_store';
import offlineDb from './offline_db';
import type PrintAgent from '../types/print_agent';
import type Printer from '../types/printer';
import type Order from '../types/order';
import can from '@shared/can';
import receiptLogo from './receipt_logo';
import { prepareKitchenDocument, prepareReceiptDocument } from './receipt_document';
import type { ReceiptHeader } from './print_order';

export interface DesktopConnection {
  agentId: string;
  token: string;
  branchId: string;
  printers: Printer[];
}

export interface WindowsPrinter { name: string; isDefault: boolean }
export interface CloudPrintJob {
  _id: string;
  printer: string;
  kind: 'kitchen' | 'receipt';
  orderKey: string;
  width: 32 | 48;
  copies: number;
  order: Order;
  header: Record<string, unknown>;
}

const client = axios.create({ baseURL: `${apiOrigin}/api/v1/print-agent`, timeout: 15000, withCredentials: false });
const connections = new Map<string, DesktopConnection>();
const polling = new Set<string>();
const pendingKey = (scope: string) => `desktop-print-assignments:${scope}`;
const pending = new Map<string, Printer[]>();
const storageKey = (scope: string) => `desktop-print:${scope}`;
export const desktopPrintScope = () => {
  const me = useAuthStore.getState().me;
  const branch = me?.workplace?.branch?._id;
  return me?.user.id && me.workplace?.restaurant._id && branch
    ? JSON.stringify([me.user.id, me.workplace.restaurant._id, branch]) : '';
};
export const desktopConnection = () => connections.get(desktopPrintScope());
export const listWindowsPrinters = () => invoke<WindowsPrinter[]>('native_printers');
export async function loadDesktopConnection(scope: string) {
  if (!scope) return undefined;
  if (connections.has(scope)) return connections.get(scope);
  const saved = await offlineDb.get<DesktopConnection>(storageKey(scope));
  if (saved && !connections.has(scope)) connections.set(scope, saved);
  return connections.get(scope);
}
async function save(scope: string, connection: DesktopConnection) {
  await offlineDb.set(storageKey(scope), connection);
  connections.set(scope, connection);
}
async function pendingAssignments(scope: string): Promise<Printer[]> {
  if (!pending.has(scope)) {
    const saved = await offlineDb.get<Printer[]>(pendingKey(scope));
    if (!pending.has(scope)) pending.set(scope, saved ?? []);
  }
  return pending.get(scope) ?? [];
}
export async function loadPrinterAssignments(scope: string): Promise<Printer[]> {
  const [connection, edits] = await Promise.all([loadDesktopConnection(scope), pendingAssignments(scope)]);
  return [...(connection?.printers ?? []).filter(p => !edits.some(e => e.systemName === p.systemName)), ...edits];
}
export async function savePrinterAssignment(scope: string, name: string, values: Pick<Printer, 'prints' | 'categoryIds'> & Partial<Pick<Printer, 'label' | 'width' | 'calibration'>>) {
  if (!scope || desktopPrintScope() !== scope || !can(useAuthStore.getState().me?.workplace, 'devices:manage')) throw Error('Printing permission required');
  // Taking every job away stays possible for a printer that is gone.
  if (values.prints.length && !(await listWindowsPrinters()).some(p => p.name === name)) throw Error('Printer is no longer installed');
  const saved = await loadPrinterAssignments(scope);
  if (desktopPrintScope() !== scope) throw Error('Restaurant changed');
  const old = saved.find(p => p.systemName === name);
  const edit: Printer = { systemName: name, calibration: values.calibration ?? old?.calibration, label: values.label ?? old?.label ?? name.slice(0, 30), present: true, width: values.width ?? old?.width ?? 48, copies: old?.copies ?? 1, prints: values.prints, categoryIds: values.prints.includes('kitchen') ? values.categoryIds : [] };
  const edits = [...(await pendingAssignments(scope)).filter(p => p.systemName !== name), edit];
  if (desktopPrintScope() !== scope) throw Error('Restaurant changed');
  if (await offlineDb.set(pendingKey(scope), edits) === undefined) throw Error('Could not save printing preferences on this PC');
  pending.set(scope, edits);
}
export async function connectDesktopPrinting(name: string) {
  const scope = desktopPrintScope();
  const branchId = useAuthStore.getState().me?.workplace?.branch?._id;
  if (!scope || !branchId) throw new Error('Select your restaurant branch first');
  const printers = (await listWindowsPrinters()).map(p => p.name);
  if (!printers.length) throw new Error('Install a Windows printer first');
  if (desktopPrintScope() !== scope) throw new Error('Restaurant changed during connection');
  const { data: agent } = await api.post<PrintAgent>('/print-agents', { name, client: 'desktop' });
  if (desktopPrintScope() !== scope) throw new Error('Restaurant changed during connection');
  if (agent.client !== 'desktop' || agent.branchId !== branchId || !agent.pairing?.code) throw new Error('The server does not support desktop printing yet');
  const { data } = await client.post<{ token: string; agent: Pick<PrintAgent, '_id' | 'branchId'>; printers: Printer[] }>('/pair', { code: agent.pairing.code, version: 'desktop-0.2.0', client: 'desktop', printers });
  if (desktopPrintScope() !== scope) throw new Error('Restaurant changed during connection');
  if (data.agent._id !== agent._id || data.agent.branchId !== branchId || !data.token) throw new Error('Invalid desktop connection');
  const connection = { agentId: agent._id, token: data.token, branchId, printers: data.printers };
  await save(scope, connection);
  return connection;
}
export async function pollDesktopPrinting(scope: string, active: () => boolean) {
  if (!scope || polling.has(scope)) return;
  polling.add(scope);
  try {
    await pollConnectedDesktop(scope, active);
  } finally {
    polling.delete(scope);
  }
}
async function pollConnectedDesktop(scope: string, active: () => boolean) {
  let connection = await loadDesktopConnection(scope);
  if (!active() || desktopPrintScope() !== scope) return;
  const edits = await pendingAssignments(scope);
  if (!active() || desktopPrintScope() !== scope) return;
  if (!connection && edits.length && can(useAuthStore.getState().me?.workplace, 'devices:manage')) {
    try { connection = await connectDesktopPrinting('Restora PC'); } catch { return; }
  }
  if (!connection || !active() || desktopPrintScope() !== scope) return;
  const linked = connection;
  const options = { headers: { Authorization: `Bearer ${connection.token}` } };
  const current = () => active() && desktopPrintScope() === scope && connections.get(scope)?.token === linked.token;
  try {
    const printers = (await listWindowsPrinters()).map(p => p.name);
    if (!current()) return;
    const { data: inventory } = await client.put<{ printers: Printer[] }>('/printers', { printers, version: 'desktop-0.2.0' }, options);
    if (!current()) return;
    let configured = inventory.printers;
    if (edits.length && can(useAuthStore.getState().me?.workplace, 'devices:manage')) {
      for (const edit of edits) {
        if (!current() || !printers.includes(edit.systemName)) continue;
        const { data: updated } = await api.patch<PrintAgent>(`/print-agents/${linked.agentId}/printers/${encodeURIComponent(edit.systemName)}`, {
          label: edit.label, prints: edit.prints, categoryIds: edit.categoryIds, width: edit.width, copies: edit.copies, calibration: syncedCalibration(edit.calibration),
        });
        if (!current()) return;
        configured = updated.printers;
        await save(scope, { ...linked, printers: configured });
        const remaining = (await pendingAssignments(scope)).filter(p => p !== edit);
        pending.set(scope, remaining);
        await offlineDb.set(pendingKey(scope), remaining);
      }
    }
    await save(scope, { ...linked, printers: configured });
    const { data: jobs } = await client.get<CloudPrintJob[]>('/jobs', options);
    for (const job of jobs) {
      if (!current()) break;
      if (job.order.branchId !== linked.branchId || !configured.some(p => p.systemName === job.printer && p.present && p.prints.includes(job.kind))) continue;
      // Keep retryable failures queued, and acknowledge only after native durable journal submission.
      // Retried jobs use the same key, printer and copy index after an acknowledgement loss.
      try {
        const restaurant = useAuthStore.getState().me?.workplace?.restaurant;
        const workplace = useAuthStore.getState().me?.workplace;
        const branch = workplace?.branch;
        const get = (key: string, fallback?: string) => typeof job.header[key] === 'string' ? job.header[key] as string : fallback;
        const header: ReceiptHeader = {
          layout: job.header.layout === 'professional' || job.header.layout === 'light' ? job.header.layout : undefined,
          restaurant: get('restaurant', restaurant?.name),
          logo: get('logo', restaurant?.logo),
          branch: get('branch', branch ? [branch.name, [branch.address, branch.area, branch.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : undefined),
          phone: get('phone', branch?.phone),
          ntn: get('ntn', workplace?.settings.receipt?.ntn),
          strn: get('strn', workplace?.settings.receipt?.strn),
          footer: get('footer', workplace?.settings.receipt?.footer),
          showVerificationQr: job.header.showVerificationQr === true,
        };
        const logoData = job.kind === 'receipt' ? await receiptLogo(header.logo, restaurant?._id ?? '') : undefined;
        const { width, calibration } = await printTarget(scope, job.printer, job.width, configured.find(p => p.systemName === job.printer)?.calibration);
        const kitchenLayout = job.header.kitchenLayout === 'lite' || job.header.kitchenLayout === 'standard'
          ? job.header.kitchenLayout
          : workplace?.settings.kitchen?.layout ?? 'standard';
        const printDocument = job.kind === 'receipt'
          ? await prepareReceiptDocument(job.order, width, header, logoData, calibration)
          : await prepareKitchenDocument(job.order, width, kitchenLayout, calibration);
        if (!current()) break;
        await invoke('native_print', { request: { ...job, branchId: linked.branchId, width, copies: 1, receiptDocument: printDocument } });
      } catch {
        continue;
      }
      if (!current()) break;
      await client.post(`/jobs/${encodeURIComponent(job._id)}`, { status: 'printed' }, options);
    }
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      if (connections.get(scope)?.token === linked.token) {
        connections.delete(scope);
        await offlineDb.set(storageKey(scope), null);
      }
    }
    // Network failures are not a disconnect; leave the queued slips for the next poll.
  }
}
