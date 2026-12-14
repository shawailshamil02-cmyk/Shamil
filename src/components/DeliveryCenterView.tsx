import React, { useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  ShieldCheck,
  Truck,
  User,
} from 'lucide-react';
import { apiFetch, formatTimeShort, formatTzs } from '../lib/api';
import { useAppPreferences } from '../lib/appPreferences';
import {
  DeliveryItem,
  DriverPublic,
  Order,
  UserAccount,
  VEHICLE_LABELS,
  VehicleType,
  ZANZIBAR_LOCATIONS,
} from '../types';

interface DeliveryCenterViewProps {
  currentUser: UserAccount;
  drivers: DriverPublic[];
  deliveries: DeliveryItem[];
  prefillOrder: Order | null;
  onClearPrefillOrder: () => void;
  onDeliveryCreated: (delivery: DeliveryItem) => void;
  onDeliveryUpdated: (delivery: DeliveryItem) => void;
  onStartDirectChat: (targetUserId: string) => void;
}

export function DeliveryCenterView({
  currentUser,
  drivers,
  deliveries,
  prefillOrder,
  onClearPrefillOrder,
  onDeliveryCreated,
  onDeliveryUpdated,
  onStartDirectChat,
}: DeliveryCenterViewProps) {
  const { tr } = useAppPreferences();
  const [vehicleType, setVehicleType] = useState<VehicleType>('bodaboda');
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [pickupLocation, setPickupLocation] = useState(
    prefillOrder ? prefillOrder.merchantName : currentUser.location || ZANZIBAR_LOCATIONS[0]
  );
  const [dropoffLocation, setDropoffLocation] = useState(
    prefillOrder ? prefillOrder.customerLocation : ZANZIBAR_LOCATIONS[1]
  );
  const [cargoSummary, setCargoSummary] = useState(
    prefillOrder ? `${prefillOrder.productName} (${prefillOrder.quantity}x)` : ''
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [driverQuotes, setDriverQuotes] = useState<Record<string, string>>({});
  const [counterOffers, setCounterOffers] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const matchingDrivers = useMemo(
    () => drivers.filter((d) => d.status === 'active' && d.vehicleType === vehicleType),
    [drivers, vehicleType]
  );

  const activeDriverChoice =
    matchingDrivers.find((d) => d.id === selectedDriverId) || matchingDrivers[0] || null;

  const handleCreateDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDriverChoice) {
      setError(tr('Hakuna dereva aliyeidhinishwa wa chombo hiki kwa sasa.', 'No verified driver for this vehicle type right now.'));
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ delivery: DeliveryItem }>('/api/deliveries', {
        method: 'POST',
        body: JSON.stringify({
          driverId: activeDriverChoice.id,
          vehicleType,
          pickupLocation,
          dropoffLocation,
          cargoSummary,
          orderId: prefillOrder?.id,
          notes,
        }),
      });
      onDeliveryCreated(res.delivery);
      onClearPrefillOrder();
      setCargoSummary('');
      setNotes('');
      setSuccessMsg(
        tr(
          `Ombi ${res.delivery.deliveryCode} limetumwa kwa dereva ${activeDriverChoice.fullName}. Subiri ataje gharama ya usafiri!`,
          `Request ${res.delivery.deliveryCode} sent to ${activeDriverChoice.fullName}. Waiting for driver fare quote.`
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Imeshindwa kutuma ombi la delivery.', 'Failed to send delivery request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDriverProposeFee = async (deliveryId: string) => {
    const val = Number(driverQuotes[deliveryId] || 0);
    if (val <= 0) return;
    setBusyId(deliveryId);
    try {
      const res = await apiFetch<{ delivery: DeliveryItem }>(
        `/api/deliveries/${deliveryId}/driver-offer`,
        {
          method: 'PATCH',
          body: JSON.stringify({ proposedFeeTzs: val }),
        }
      );
      onDeliveryUpdated(res.delivery);
    } finally {
      setBusyId(null);
    }
  };

  const handleCustomerResponse = async (
    deliveryId: string,
    action: 'accept' | 'counter' | 'cancel'
  ) => {
    setBusyId(deliveryId);
    try {
      const res = await apiFetch<{ delivery: DeliveryItem }>(
        `/api/deliveries/${deliveryId}/customer-response`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            action,
            counterFeeTzs: action === 'counter' ? Number(counterOffers[deliveryId] || 0) : undefined,
          }),
        }
      );
      onDeliveryUpdated(res.delivery);
    } finally {
      setBusyId(null);
    }
  };

  const handleDriverAcceptCounter = async (deliveryId: string) => {
    setBusyId(deliveryId);
    try {
      const res = await apiFetch<{ delivery: DeliveryItem }>(
        `/api/deliveries/${deliveryId}/driver-accept-counter`,
        { method: 'PATCH' }
      );
      onDeliveryUpdated(res.delivery);
    } finally {
      setBusyId(null);
    }
  };

  const handleDriverStatus = async (
    deliveryId: string,
    payload: { status?: 'picked_up' | 'delivered'; driverPaid?: boolean }
  ) => {
    setBusyId(deliveryId);
    try {
      const res = await apiFetch<{ delivery: DeliveryItem }>(
        `/api/deliveries/${deliveryId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
      onDeliveryUpdated(res.delivery);
    } finally {
      setBusyId(null);
    }
  };

  const statusLabel = (d: DeliveryItem) => {
    switch (d.status) {
      case 'requested':
        return tr('Inasubiri Bei ya Dereva', 'Awaiting Driver Quote');
      case 'driver_quoted':
        return `${tr('Dereva:', 'Driver:')} ${formatTzs(d.driverProposedFeeTzs || 0)}`;
      case 'customer_countered':
        return `${tr('Mteja:', 'Customer:')} ${formatTzs(d.customerCounterFeeTzs || 0)}`;
      case 'accepted':
        return `${tr('Imekubaliwa', 'Agreed')} · ${formatTzs(d.agreedFeeTzs || 0)}`;
      case 'picked_up':
        return tr('Mzigo Uko Njiani', 'Picked Up / On Way');
      case 'delivered':
        return tr('Mzigo Umefika (Delivered)', 'Delivered');
      default:
        return tr('Imesitishwa', 'Cancelled');
    }
  };

  const cardClass = 'bg-white dark:bg-[#101B2D] border border-stone-200 dark:border-slate-800 rounded-2xl';
  const inputClass =
    'w-full px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#072540] dark:text-white">
          {tr('Usafirishaji & Delivery (ZOM Express)', 'ZOM Express Delivery')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {currentUser.role === 'driver'
            ? tr(
                'Pokea maombi ya mizigo, taja bei yako, kubali mapatano ya mteja, na thibitisha mzigo ukifika na kulipwa.',
                'Receive cargo requests, propose your fare, negotiate, and confirm completed trips.'
              )
            : tr(
                'Chagua Bodaboda, Bajaji au Guta, taja sehemu ya kuchukua na kupeleka, patana bei na dereva.',
                'Pick Bodaboda, Bajaji or Guta, enter pickup and dropoff, and negotiate fare with the driver.'
              )}
        </p>
      </div>

      {currentUser.role !== 'driver' && (
        <form onSubmit={handleCreateDelivery} className={`${cardClass} rounded-3xl p-5 sm:p-6 space-y-4`}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-[#072540] dark:text-white">
              {prefillOrder
                ? `${tr('Omba Delivery Kwa Oda', 'Delivery for Order')} ${prefillOrder.receiptNumber}`
                : tr('Agiza Usafiri wa Mzigo', 'Request Delivery Ride')}
            </h2>
            {prefillOrder && (
              <button
                type="button"
                onClick={onClearPrefillOrder}
                className="text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                {tr('Ondoa Oda Iliyounganishwa', 'Detach Order')}
              </button>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
              {successMsg}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            {(['bodaboda', 'bajaji', 'guta'] as VehicleType[]).map((vt) => (
              <button
                key={vt}
                type="button"
                onClick={() => setVehicleType(vt)}
                className={`p-3 rounded-2xl border text-center transition-colors ${
                  vehicleType === vt
                    ? 'border-[#0070F3] bg-sky-50 dark:bg-sky-950/60 text-[#072540] dark:text-sky-300'
                    : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <div className="flex justify-center mb-1">
                  {vt === 'guta' ? <Truck className="w-5 h-5" /> : <Bike className="w-5 h-5" />}
                </div>
                <div className="text-xs font-bold capitalize">{vt}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Sehemu ya Kuchukua Mzigo (Pickup)', 'Pickup Location')}
              </label>
              <input
                type="text"
                required
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder="Stone Town / Michenzani"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Sehemu ya Kupeleka Mzigo (Dropoff)', 'Dropoff Location')}
              </label>
              <input
                type="text"
                required
                value={dropoffLocation}
                onChange={(e) => setDropoffLocation(e.target.value)}
                placeholder="Fuoni / Chukwani"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Aina ya Mzigo / Bidhaa', 'Cargo / Item Description')}
              </label>
              <input
                type="text"
                required
                value={cargoSummary}
                onChange={(e) => setCargoSummary(e.target.value)}
                placeholder={tr('Mfano: Katoni 2 za viungo...', 'e.g. 2 boxes of spices...')}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {tr('Chagua Dereva', 'Select Driver')} ({VEHICLE_LABELS[vehicleType]})
              </label>
              {matchingDrivers.length === 0 ? (
                <div className="px-4 py-2.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-xs text-amber-800 dark:text-amber-200">
                  {tr(`Hakuna dereva wa ${vehicleType} kwa sasa.`, `No ${vehicleType} driver available.`)}
                </div>
              ) : (
                <select
                  value={activeDriverChoice?.id || ''}
                  onChange={(e) => setSelectedDriverId(e.target.value)}
                  className={inputClass}
                >
                  {matchingDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} · {d.plateNumber} ({d.location})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {tr('Maelezo ya Ziada Kwa Dereva (Hiari)', 'Extra Instructions (Optional)')}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr('Mfano: Mzigo ni mwepesi, piga ukifika...', 'e.g. Call on arrival...')}
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !activeDriverChoice}
            className="w-full py-3 rounded-xl bg-[#0070F3] text-white text-sm font-bold hover:bg-[#005ad1] disabled:opacity-50"
          >
            {submitting
              ? tr('Inatuma Ombi...', 'Sending Request...')
              : tr('Tuma Ombi kwa Dereva & Subiri Bei', 'Request Driver & Wait for Quote')}
          </button>
        </form>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#072540] dark:text-white">
          {tr('Safari & Mapatano ya Delivery', 'Delivery Trips & Fare Quotes')} ({deliveries.length})
        </h2>

        {deliveries.length === 0 ? (
          <div className={`${cardClass} rounded-3xl p-10 text-center space-y-2`}>
            <Package className="w-9 h-9 text-slate-400 mx-auto" />
            <h3 className="text-base font-bold text-[#072540] dark:text-white">
              {tr('Hakuna Safari za Delivery Bado', 'No Delivery Trips Yet')}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tr(
                'Maombi yote ya usafirishaji na mapatano ya bei na madereva yataonekana hapa.',
                'Delivery requests and driver negotiations will appear here.'
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {deliveries.map((d) => {
              const isDriver = currentUser.id === d.driverId;
              const isCustomerOrRequester =
                currentUser.id === d.customerId ||
                currentUser.id === d.requesterId ||
                currentUser.role === 'admin';
              const tripConfirmed = ['accepted', 'picked_up', 'delivered'].includes(d.status);

              return (
                <div key={d.id} className={`${cardClass} p-4 sm:p-5 space-y-4`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 dark:border-slate-800 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-[#072540] dark:text-white">{d.deliveryCode}</span>
                        {d.receiptNumber && (
                          <span className="font-mono text-[#0070F3] dark:text-sky-400">Oda: {d.receiptNumber}</span>
                        )}
                        <span>{formatTimeShort(d.createdAt)}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#072540] dark:text-white mt-1">{d.cargoSummary}</h3>
                    </div>

                    <div className="text-xs font-bold px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-[#072540] dark:text-sky-300 border border-sky-200 dark:border-sky-800 self-start sm:self-auto">
                      {statusLabel(d)}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-xl p-3.5">
                    <div className="space-y-1">
                      <div className="font-semibold text-[#072540] dark:text-white flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#0070F3]" />
                        {tr('Njia', 'Route')} ({d.vehicleType.toUpperCase()})
                      </div>
                      <div>{tr('Kutoka:', 'From:')} <strong>{d.pickupLocation}</strong></div>
                      <div>{tr('Kwenda:', 'To:')} <strong>{d.dropoffLocation}</strong></div>
                      <div>{tr('Mteja:', 'Customer:')} {d.customerName} ({d.customerPhone})</div>
                    </div>

                    <div className="flex items-center gap-3">
                      {d.driverSnapshot.avatarUrl ? (
                        <img
                          src={d.driverSnapshot.avatarUrl}
                          alt={d.driverSnapshot.fullName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover border border-stone-300 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#072540] text-white flex items-center justify-center shrink-0">
                          <User className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-[#072540] dark:text-white truncate">
                          {tr('Dereva:', 'Driver:')} {d.driverSnapshot.fullName}
                        </div>
                        <div className="font-mono text-slate-700 dark:text-slate-300">
                          {d.driverSnapshot.phone} · {d.driverSnapshot.plateNumber}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">{d.driverSnapshot.location}</div>
                      </div>
                    </div>
                  </div>

                  {isDriver && d.status === 'requested' && (
                    <div className="flex flex-wrap items-center gap-2 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
                      <input
                        type="number"
                        min={500}
                        value={driverQuotes[d.id] || ''}
                        onChange={(e) => setDriverQuotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        placeholder={tr('Weka bei yako (TZS)', 'Enter your fare (TZS)')}
                        className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                      />
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => handleDriverProposeFee(d.id)}
                        className="px-4 py-2 rounded-lg bg-[#072540] dark:bg-sky-600 text-white text-xs font-bold min-h-[40px]"
                      >
                        {tr('Tuma Bei kwa Mteja', 'Send Fare Quote')}
                      </button>
                    </div>
                  )}

                  {isCustomerOrRequester && d.status === 'driver_quoted' && (
                    <div className="bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl p-3.5 space-y-3">
                      <div className="text-xs font-semibold text-[#072540] dark:text-white">
                        {tr('Dereva ametaja gharama:', 'Driver quoted:')}{' '}
                        <span className="font-mono text-sm">{formatTzs(d.driverProposedFeeTzs || 0)}</span>.{' '}
                        {tr('Kubali au taja kiwango ulichonacho:', 'Accept or send counter-offer:')}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleCustomerResponse(d.id, 'accept')}
                          className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold min-h-[40px]"
                        >
                          {tr('Kubali Bei Hii', 'Accept Quote')}
                        </button>
                        <input
                          type="number"
                          min={500}
                          value={counterOffers[d.id] || ''}
                          onChange={(e) => setCounterOffers((prev) => ({ ...prev, [d.id]: e.target.value }))}
                          placeholder={tr('Nina kiasi hiki (TZS)...', 'Counter offer (TZS)...')}
                          className="flex-1 min-w-[150px] px-3 py-2 rounded-xl border border-stone-300 dark:border-slate-700 text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                        />
                        <button
                          type="button"
                          disabled={busyId === d.id || !counterOffers[d.id]}
                          onClick={() => handleCustomerResponse(d.id, 'counter')}
                          className="px-4 py-2 rounded-xl bg-[#0070F3] text-white text-xs font-bold min-h-[40px]"
                        >
                          {tr('Tuma Ofa Yangu', 'Send Counter')}
                        </button>
                      </div>
                    </div>
                  )}

                  {isDriver && d.status === 'customer_countered' && (
                    <div className="bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs font-semibold text-[#072540] dark:text-white">
                        {tr('Mteja amependekeza kukupa', 'Customer offered')}{' '}
                        <span className="font-mono text-sm text-[#0070F3] dark:text-sky-400">
                          {formatTzs(d.customerCounterFeeTzs || 0)}
                        </span>.
                      </div>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() => handleDriverAcceptCounter(d.id)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold min-h-[40px]"
                      >
                        {tr('Kubali & Anza Safari', 'Accept & Start Trip')}
                      </button>
                    </div>
                  )}

                  {tripConfirmed && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {isDriver && d.status === 'accepted' && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleDriverStatus(d.id, { status: 'picked_up' })}
                          className="px-4 py-2 rounded-xl bg-[#0070F3] text-white text-xs font-bold min-h-[40px]"
                        >
                          {tr('Nimechukua Mzigo (Njiani)', 'Picked Up')}
                        </button>
                      )}
                      {isDriver && d.status === 'picked_up' && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleDriverStatus(d.id, { status: 'delivered' })}
                          className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold min-h-[40px]"
                        >
                          {tr('Mzigo Umefika (Delivered)', 'Mark Delivered')}
                        </button>
                      )}
                      {isDriver && !d.driverPaid && d.status === 'delivered' && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleDriverStatus(d.id, { driverPaid: true })}
                          className="px-4 py-2 rounded-xl bg-[#072540] dark:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {tr('Thibitisha Nimelipwa', 'Confirm Paid')} ({formatTzs(d.agreedFeeTzs || 0)})
                        </button>
                      )}
                      {d.driverPaid && (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" />
                          {tr('Dereva Amelipwa', 'Driver Paid')} ({formatTzs(d.agreedFeeTzs || 0)})
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onStartDirectChat(isDriver ? d.customerId : d.driverId)}
                        className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {tr('Chati', 'Chat')}
                      </button>
                      <a
                        href={`tel:${isDriver ? d.customerPhone : d.driverSnapshot.phone}`}
                        className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        {tr('Piga Simu', 'Call')}
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
