import React, { useState } from 'react';
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  MessageSquare,
  PackageCheck,
  Phone,
  Printer,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatTimeShort, formatTzs } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import { downloadReceiptWithZomLogo } from '../lib/notifications';
import { CallKind, Order, UserAccount, ZOM_LOGO_URL } from '../types';

interface OrdersAndReceiptsViewProps {
  currentUser: UserAccount;
  orders: Order[];
  onOrderUpdated: (order: Order) => void;
  onStartDirectChat: (targetUserId: string) => void;
  onStartDirectCall: (targetUserId: string, targetName: string, kind: CallKind) => void;
  onRequestDeliveryForOrder: (order: Order) => void;
}

export function OrdersAndReceiptsView({
  currentUser,
  orders,
  onOrderUpdated,
  onStartDirectChat,
  onStartDirectCall,
  onRequestDeliveryForOrder,
}: OrdersAndReceiptsViewProps) {
  const { tr } = useAppPreferences();
  const [selectedReceipt, setSelectedReceipt] = useState<Order | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [etaInput, setEtaInput] = useState('');
  const [deliveryStatusInput, setDeliveryStatusInput] = useState<'preparing' | 'on_the_way' | 'delivered'>('on_the_way');
  const [savingId, setSavingId] = useState<string | null>(null);

  // Report Merchant modal
  const [reportingOrder, setReportingOrder] = useState<Order | null>(null);
  const [reportReason, setReportReason] = useState('Kuchelewesha mzigo au kutopatikana');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSending, setReportSending] = useState(false);
  const [reportDone, setReportDone] = useState(false);

  const handleMerchantConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    setSavingId(editingOrder.id);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${editingOrder.id}/merchant-update`, {
        method: 'PATCH',
        body: JSON.stringify({
          paymentStatus: 'paid_confirmed',
          deliveryStatus: deliveryStatusInput,
          deliveryEta: etaInput || 'Ndani ya saa 2',
        }),
      });
      onOrderUpdated(res.order);
      setEditingOrder(null);
      setEtaInput('');
    } finally {
      setSavingId(null);
    }
  };

  const handleCustomerDelivered = async (orderId: string) => {
    setSavingId(orderId);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${orderId}/customer-delivered`, {
        method: 'PATCH',
      });
      onOrderUpdated(res.order);
    } finally {
      setSavingId(null);
    }
  };

  const handleSendReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingOrder) return;
    setReportSending(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          merchantId: reportingOrder.merchantId,
          orderId: reportingOrder.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      setReportDone(true);
      setReportDetails('');
    } finally {
      setReportSending(false);
    }
  };

  const cardClass = 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl';
  const inputClass =
    'w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#072540] dark:text-white">
          {currentUser.role === 'merchant'
            ? tr('Oda za Wateja & Malipo', 'Customer Orders & Payments')
            : tr('My Oda & Risiti Zangu', 'My Orders & Receipts')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {currentUser.role === 'merchant'
            ? tr(
                'Thibitisha malipo ya wateja, weka muda wa kufika mzigo, na uombe dereva wa delivery.',
                'Confirm payments, set delivery ETA, and dispatch drivers.'
              )
            : tr(
                'Fuatilia oda zako, pakua risiti yenye logo ya ZOM, omba delivery au piga simu / chati.',
                'Track orders, download ZOM receipts, request delivery, or chat/call.'
              )}
        </p>
      </div>

      {orders.length === 0 ? (
        <div className={`${cardClass} rounded-3xl p-10 text-center space-y-2`}>
          <FileText className="w-9 h-9 text-slate-400 mx-auto" />
          <h2 className="text-lg font-bold text-[#072540] dark:text-white">
            {tr('Bado Hakuna Oda', 'No Orders Yet')}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {tr(
              'Oda zote zilizotumwa au kupokelewa zitaonekana hapa pamoja na risiti zake.',
              'All placed or received orders and receipts will appear here.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isMerchantOwner = currentUser.id === order.merchantOwnerId || currentUser.role === 'admin';
            const isCustomer = currentUser.id === order.customerId;
            const counterpartId = isCustomer ? order.merchantOwnerId : order.customerId;
            const counterpartName = isCustomer ? order.merchantName : order.customerName;

            return (
              <div key={order.id} className={`${cardClass} p-4 sm:p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-slate-800 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-bold text-[#072540] dark:text-white">
                        {order.receiptNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimeShort(order.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          order.paymentStatus === 'paid_confirmed'
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-amber-700 dark:text-amber-400 font-semibold'
                        }
                      >
                        {order.paymentStatus === 'paid_confirmed'
                          ? tr('Malipo Yamethibitishwa', 'Payment Confirmed')
                          : tr('Inasubiri Malipo', 'Awaiting Payment')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#072540] dark:text-white mt-1">
                      {order.productName} ({order.quantity}x)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('Kipimo:', 'Size:')} {order.selectedSize} · {formatTzs(order.unitPriceTzs)}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className="text-lg font-bold font-mono text-[#072540] dark:text-sky-300 tabular-nums">
                      {formatTzs(order.totalTzs)}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('Hali:', 'Status:')}{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {order.deliveryStatus === 'delivered'
                          ? tr('Mzigo Umefika (Delivered)', 'Delivered')
                          : order.deliveryStatus === 'on_the_way'
                            ? tr('Mzigo Uko Njiani', 'On the Way')
                            : tr('Unaandaliwa', 'Preparing')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-xl p-3.5">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {tr('Mfanyabiashara · Lipa Namba', 'Merchant · Lipa Namba')}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {order.merchantName} ·{' '}
                      <span className="font-mono text-[#0070F3] dark:text-sky-400">{order.lipaNumber}</span>
                    </div>
                    <div className="font-mono text-slate-600 dark:text-slate-400">
                      {order.lipaNetwork || 'Biashara'} · {order.merchantPhone}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">{tr('Mteja & Mahali', 'Customer & Location')}</div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {order.customerName} ({order.customerPhone})
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">{order.customerLocation}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">{tr('Muda wa Kufika Mzigo (ETA)', 'ETA')}</div>
                    <div className="font-semibold text-[#072540] dark:text-white flex items-center gap-1.5 mt-0.5">
                      <Clock className="w-3.5 h-3.5 text-[#0070F3]" />
                      {order.deliveryEta}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.paymentStatus === 'paid_confirmed' && (
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(order)}
                      className="px-3.5 py-2 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {tr('Risiti Kamili', 'View Receipt')}
                    </button>
                  )}

                  {isMerchantOwner && order.deliveryStatus !== 'delivered' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOrder(order);
                        setEtaInput(
                          order.deliveryEta === 'Inasubiri uthibitisho wa malipo'
                            ? 'Ndani ya saa 2'
                            : order.deliveryEta
                        );
                        setDeliveryStatusInput(
                          order.deliveryStatus === 'preparing' ? 'on_the_way' : order.deliveryStatus
                        );
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {order.paymentStatus === 'paid_confirmed'
                        ? tr('Sasisha Muda / Hali', 'Update ETA / Status')
                        : tr('Thibitisha Malipo & Weka Muda', 'Confirm Payment & ETA')}
                    </button>
                  )}

                  {order.deliveryStatus !== 'delivered' && (
                    <button
                      type="button"
                      onClick={() => onRequestDeliveryForOrder(order)}
                      className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <Bike className="w-3.5 h-3.5" />
                      {tr('Omba Delivery', 'Request Delivery')}
                    </button>
                  )}

                  {isCustomer && order.paymentStatus === 'paid_confirmed' && order.deliveryStatus !== 'delivered' && (
                    <button
                      type="button"
                      disabled={savingId === order.id}
                      onClick={() => handleCustomerDelivered(order.id)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      {tr('Mzigo Umenifikia', 'Mark Received')}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onStartDirectChat(counterpartId)}
                    className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[40px]"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {tr('Chati', 'Chat')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartDirectCall(counterpartId, counterpartName, 'voice')}
                    className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[40px]"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartDirectCall(counterpartId, counterpartName, 'video')}
                    className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[40px]"
                  >
                    <Video className="w-3.5 h-3.5" />
                    Video
                  </button>
                  {isCustomer && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportingOrder(order);
                        setReportDone(false);
                      }}
                      className="px-3 py-2 rounded-xl border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold inline-flex items-center gap-1 min-h-[40px]"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {tr('Ripoti Admin', 'Report')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Merchant Payment Confirmation & ETA Modal */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#101B2D] w-full max-w-md rounded-3xl border border-stone-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#072540] dark:text-white">
                {tr('Thibitisha Malipo & Weka Muda', 'Confirm Payment & ETA')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleMerchantConfirm} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Muda wa Kufika Mzigo kwa Mteja (ETA)', 'Delivery ETA')}
                </label>
                <input
                  type="text"
                  required
                  value={etaInput}
                  onChange={(e) => setEtaInput(e.target.value)}
                  placeholder="Ndani ya saa 2"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {tr('Hali ya Usafirishaji', 'Delivery Status')}
                </label>
                <select
                  value={deliveryStatusInput}
                  onChange={(e) => setDeliveryStatusInput(e.target.value as 'preparing' | 'on_the_way' | 'delivered')}
                  className={inputClass}
                >
                  <option value="preparing">{tr('Inaandaliwa', 'Preparing')}</option>
                  <option value="on_the_way">{tr('Mzigo Uko Njiani', 'On the Way')}</option>
                  <option value="delivered">{tr('Umefika', 'Delivered')}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={savingId === editingOrder.id}
                className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-semibold hover:bg-[#005ad1]"
              >
                {savingId === editingOrder.id ? tr('Inahifadhi...', 'Saving...') : tr('Thibitisha Malipo na Toa Risiti', 'Confirm & Issue Receipt')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Official Detailed ZOM Receipt Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#101B2D] w-full max-w-md rounded-3xl border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-200 dark:border-slate-800 pb-4 gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={ZOM_LOGO_URL}
                  alt="ZOM"
                  className="w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#0070F3] dark:text-sky-400">
                    {tr('RISITI RASMI YA MALIPO', 'OFFICIAL PAYMENT RECEIPT')}
                  </div>
                  <h3 className="text-base font-bold text-[#072540] dark:text-white truncate">
                    Zanzibar Online Market (ZOM)
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Namba ya Risiti', 'Receipt #')}</span>
                <span className="font-mono font-bold text-[#072540] dark:text-white">{selectedReceipt.receiptNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Tarehe', 'Date')}</span>
                <span className="font-mono text-slate-800 dark:text-slate-200">{formatTimeShort(selectedReceipt.updatedAt)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Mteja', 'Customer')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {selectedReceipt.customerName} ({selectedReceipt.customerPhone})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Mahali', 'Location')}</span>
                <span className="text-slate-800 dark:text-slate-200">{selectedReceipt.customerLocation}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Mfanyabiashara', 'Merchant')}</span>
                <span className="font-semibold text-slate-900 dark:text-white">{selectedReceipt.merchantName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Lipa Namba</span>
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {selectedReceipt.lipaNumber} ({selectedReceipt.lipaNetwork || 'Biashara'})
                </span>
              </div>
              <div className="border-t border-dashed border-stone-300 dark:border-slate-700 my-3 pt-3 space-y-1.5">
                <div className="font-bold text-[#072540] dark:text-white">{selectedReceipt.productName}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Kipimo:', 'Size:')} {selectedReceipt.selectedSize}</div>
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>{tr('Bei × Idadi', 'Price × Qty')}</span>
                  <span className="font-mono">
                    {formatTzs(selectedReceipt.unitPriceTzs)} × {selectedReceipt.quantity}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-stone-100 dark:border-slate-800">
                  <span className="font-bold text-[#072540] dark:text-white">{tr('JUMLA', 'TOTAL')}</span>
                  <span className="font-mono font-bold text-[#072540] dark:text-sky-300 tabular-nums">
                    {formatTzs(selectedReceipt.totalTzs)}
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                <div className="font-bold">{tr('MALIPO YAMETHIBITISHWA', 'PAYMENT CONFIRMED')}</div>
                <div>{tr('Muda wa Kufika Mzigo:', 'Delivery ETA:')} {selectedReceipt.deliveryEta}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => downloadReceiptWithZomLogo(selectedReceipt)}
                className="w-full py-2.5 px-3 rounded-xl bg-[#0070F3] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                {tr('Pakua Risiti (ZOM)', 'Download Receipt')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-2.5 px-3 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                {tr('Chapisha', 'Print')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Merchant Modal */}
      {reportingOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#101B2D] w-full max-w-md rounded-3xl border border-stone-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#072540] dark:text-white">{tr('Ripoti kwa Admin', 'Report to Admin')}</h3>
              <button
                type="button"
                onClick={() => setReportingOrder(null)}
                className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr('Unamripoti', 'Reporting')} <span className="font-bold">{reportingOrder.merchantName}</span> ({reportingOrder.receiptNumber}).
            </p>
            {reportDone ? (
              <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sm text-[#072540] dark:text-white space-y-2">
                <div className="font-bold">{tr('Ripoti Imetumwa kwa Admin!', 'Report Submitted!')}</div>
                <p>{tr('Admin atapitia tatizo hili na kuchukua hatua.', 'Admin will review and act on this report.')}</p>
                <button
                  type="button"
                  onClick={() => setReportingOrder(null)}
                  className="px-4 py-2 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-semibold"
                >
                  {tr('Funga', 'Close')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSendReport} className="space-y-3">
                <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className={inputClass}>
                  <option value="Kuchelewesha mzigo au kutopatikana">Kuchelewesha mzigo au kutopatikana</option>
                  <option value="Bidhaa hailingani na maelezo">Bidhaa hailingani na maelezo</option>
                  <option value="Tatizo la malipo / Lipa Namba">Tatizo la malipo / Lipa Namba</option>
                  <option value="Lugha chafu au utapeli">Lugha chafu au utapeli</option>
                </select>
                <textarea
                  required
                  rows={4}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder={tr('Eleza changamoto...', 'Explain issue...')}
                  className={inputClass}
                />
                <button type="submit" disabled={reportSending} className="w-full py-3 rounded-xl bg-red-600 text-white text-sm font-semibold">
                  {reportSending ? tr('Inatuma...', 'Sending...') : tr('Tuma Ripoti kwa Admin', 'Submit Report')}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
