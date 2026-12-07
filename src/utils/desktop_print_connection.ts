import axios from 'axios';
import { invoke } from '@tauri-apps/api/core';
import api from '../config/api';
import apiOrigin from '../constants/api_origin';
import useAuthStore from '../store/auth_store';
import offlineDb from './offline_db';
import type PrintAgent from '../types/print_agent';
import type Printer from '../types/printer';
import type Order from '../types/order';
import { getPrinterModes } from './printer_mode';
import receiptLogo from './receipt_logo';
import { renderReceiptPng } from './receipt_raster';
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
export async function connectDesktopPrinting(name: string) {
  const scope = desktopPrintScope();
  const branchId = useAuthStore.getState().me?.workplace?.branch?._id;
  if (!scope || !branchId) throw new Error('Select your restaurant branch first');
  const printers = (await listWindowsPrinters()).map(p => p.name);
  if (!printers.length) throw new Error('Install a Windows thermal printer first');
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
  const connection = await loadDesktopConnection(scope);
  if (!connection || !active() || desktopPrintScope() !== scope) return;
  const options = { headers: { Authorization: `Bearer ${connection.token}` } };
  const current = () => active() && desktopPrintScope() === scope && connections.get(scope)?.token === connection.token;
  try {
    const printers = (await listWindowsPrinters()).map(p => p.name);
    if (!current()) return;
    const { data: inventory } = await client.put<{ printers: Printer[] }>('/printers', { printers, version: 'desktop-0.2.0' }, options);
    if (!current()) return;
    await save(scope, { ...connection, printers: inventory.printers });
    const { data: jobs } = await client.get<CloudPrintJob[]>('/jobs', options);
    for (const job of jobs) {
      if (!current()) break;
      if (job.order.branchId !== connection.branchId || !inventory.printers.some(p => p.systemName === job.printer && p.present && p.prints.includes(job.kind))) continue;
      // Keep retryable failures queued, and acknowledge only after native durable journal submission.
      // Retried jobs use the same key, printer and copy index after an acknowledgement loss.
      try {
        const restaurant = useAuthStore.getState().me?.workplace?.restaurant;
        const logoData = job.kind === 'receipt' ? await receiptLogo(job.header.logo ?? restaurant?.logo ?? useAuthStore.getState().me?.workplace?.settings.logo, restaurant?._id ?? '') : undefined;
        const workplace = useAuthStore.getState().me?.workplace;
        const branch = workplace?.branch;
        const get = (key: string, fallback?: string) => typeof job.header[key] === 'string' ? job.header[key] as string : fallback;
        const header: ReceiptHeader = {
          restaurant: get('restaurant', restaurant?.name),
          logo: get('logo', restaurant?.logo ?? workplace?.settings.logo),
          branch: get('branch', branch ? [branch.name, branch.address, branch.area, branch.city].filter(Boolean).join(', ') : undefined),
          phone: get('phone', branch?.phone),
          ntn: get('ntn', workplace?.settings.receipt?.ntn),
          strn: get('strn', workplace?.settings.receipt?.strn),
          footer: get('footer', workplace?.settings.receipt?.footer),
        };
        const receiptPng = job.kind === 'receipt' ? await renderReceiptPng(job.order, job.width, header, logoData) : undefined;
        if (!current()) break;
        await invoke('native_print', { request: { ...job, branchId: connection.branchId, printerModes: getPrinterModes(), logoData, receiptPng } });
      } catch {
        continue;
      }
      if (!current()) break;
      await client.post(`/jobs/${encodeURIComponent(job._id)}`, { status: 'printed' }, options);
    }
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      if (connections.get(scope)?.token === connection.token) {
        connections.delete(scope);
        await offlineDb.set(storageKey(scope), null);
      }
    }
    // Network failures are not a disconnect; leave the queued slips for the next poll.
  }
}
