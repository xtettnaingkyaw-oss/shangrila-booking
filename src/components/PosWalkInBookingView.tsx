import React, { useState, useMemo, useEffect } from 'react';
import {
  Phone,
  Calendar,
  Clock,
  MapPin,
  Building2,
  Home,
  Store,
  User,
  CreditCard,
  Printer,
  CheckCircle,
  Trash2,
  Search,
  Plus,
  Minus,
  AlertTriangle,
  ShieldCheck,
  Wallet,
  X,
  Check,
  ChevronRight
} from 'lucide-react';
import {
  AppData,
  formatPrice,
  BOOKING_TIME_SLOTS,
  parseTimeTextToMinutes,
  formatMinutesTo12Hr,
  getTherapistBlockedSlotsForDate,
  isHotelOrHomeServiceBooking,
  bookingMatchesTherapist
} from '../shared';

export interface WalkInSelectedItem {
  id?: string;
  name: string;
  durationMins: number;
  price: number;
  qty: number;
  isOutcallItem?: boolean;
}

export interface WalkInCreatePayload {
  customerName: string;
  customerPhone: string;
  serviceLocation: 'in_spa' | 'hotel' | 'home';
  outcallAddress: string;
  outcallLocationNote: string;
  date: string;
  time: string;
  therapist: string;
  items: WalkInSelectedItem[];
  totalAmount: number;
  totalDurationMins: number;
  paymentStatus: 'unpaid' | 'deposit_only' | 'paid_in_full';
  paymentMethod: string;
  depositPaid: number;
  balanceDue: number;
  paymentTransferRef: string;
  notes: string;
}

export interface WalkInPaymentUpdatePayload {
  booking: any;
  paymentStatus: 'unpaid' | 'deposit_only' | 'paid_in_full';
  paymentMethod: string;
  depositPaid: number;
  balanceDue: number;
  paymentTransferRef: string;
}

interface PosWalkInBookingViewProps {
  appData: AppData | null;
  allBookings: any[];
  activeWalkInBookings: any[];
  savedExtraItems: Array<{ id: string; name: string; price: number }>;
  paymentOptions: string[];
  processing: boolean;
  onCreateBooking: (payload: WalkInCreatePayload) => Promise<{ ok: boolean; invoiceNo?: string; error?: string }>;
  onIssueVoucherAndClockIn: (booking: any) => Promise<{ ok: boolean; error?: string }>;
  onCompleteBooking: (booking: any) => Promise<{ ok: boolean; error?: string }>;
  onCancelBooking: (booking: any) => Promise<{ ok: boolean; error?: string }>;
  onUpdatePayment: (payload: WalkInPaymentUpdatePayload) => Promise<{ ok: boolean; error?: string }>;
  parseServiceDurationMinutes: (nameStr?: string, durationStr?: string) => number;
  renderOutcallBadge: (booking: any) => React.ReactNode;
}

const getLocalDateOffsetStr = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatDisplayDate = (dateStr: string) => {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getFixedPackageRange = (items: WalkInSelectedItem[]): { start: string; end: string; nextDay: boolean; label: string } | null => {
  const joined = items.map((i) => i.name.toLowerCase()).join(' ');
  if (joined.includes('whole night')) return { start: '8:00 PM', end: '8:00 AM', nextDay: true, label: '8:00 PM to 8:00 AM (Next Day)' };
  if (joined.includes('whole day')) return { start: '7:00 AM', end: '7:00 PM', nextDay: false, label: '7:00 AM to 7:00 PM' };
  if (joined.includes('half day')) return { start: '6:00 AM', end: '12:00 PM', nextDay: false, label: '6:00 AM to 12:00 PM' };
  if (joined.includes('24hr') || joined.includes('24 hr') || joined.includes('day & night')) {
    return { start: '7:00 AM', end: '7:00 AM', nextDay: true, label: '7:00 AM to 7:00 AM (Next Day)' };
  }
  return null;
};

const getDefaultUpcomingSlot = (): string => {
  const now = new Date();
  const totalMins = now.getHours() * 60 + now.getMinutes();
  const nextHalfHour = Math.ceil((totalMins + 15) / 30) * 30;
  const formatted = formatMinutesTo12Hr(nextHalfHour);
  if (BOOKING_TIME_SLOTS.includes(formatted)) return formatted;
  return '2:00 PM';
};

export const PosWalkInBookingView: React.FC<PosWalkInBookingViewProps> = ({
  appData,
  allBookings,
  activeWalkInBookings,
  savedExtraItems,
  paymentOptions,
  processing,
  onCreateBooking,
  onIssueVoucherAndClockIn,
  onCompleteBooking,
  onCancelBooking,
  onUpdatePayment,
  parseServiceDurationMinutes,
  renderOutcallBadge
}) => {
  const todayStr = useMemo(() => getLocalDateOffsetStr(0), []);
  const tomorrowStr = useMemo(() => getLocalDateOffsetStr(1), []);
  const dayPlus2Str = useMemo(() => getLocalDateOffsetStr(2), []);
  const dayPlus3Str = useMemo(() => getLocalDateOffsetStr(3), []);

  const visibleTherapists = useMemo(
    () => (appData?.therapists || []).filter((t: any) => !t.isArchived && t.visibilityStatus !== 'hidden' && !t.isHidden),
    [appData?.therapists]
  );

  // Mobile pane toggle (Desktop always shows side-by-side)
  const [mobilePane, setMobilePane] = useState<'create' | 'list'>('create');
  const [listFilter, setListFilter] = useState<'all' | 'waiting' | 'in_service' | 'outcall' | 'due'>('all');

  // Form states
  const [serviceLocation, setServiceLocation] = useState<'in_spa' | 'hotel' | 'home'>('in_spa');
  const [outcallAddress, setOutcallAddress] = useState('');
  const [outcallLocationNote, setOutcallLocationNote] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [bookingDate, setBookingDate] = useState(todayStr);
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>(() => getDefaultUpcomingSlot());
  const [timePeriod, setTimePeriod] = useState<'morning' | 'afternoon' | 'evening'>(() => {
    const h = new Date().getHours();
    if (h < 12) return 'morning';
    if (h < 18) return 'afternoon';
    return 'evening';
  });
  const [showPastSlots, setShowPastSlots] = useState(false);

  const [therapist1, setTherapist1] = useState<string>(() => visibleTherapists[0]?.name || 'Therapist No-1');
  const [therapist2, setTherapist2] = useState<string>('');

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [serviceSearch, setServiceSearch] = useState('');
  const [selectedItems, setSelectedItems] = useState<WalkInSelectedItem[]>([]);

  // Payment states
  const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'deposit_only' | 'paid_in_full'>('unpaid');
  const [paymentMethod, setPaymentMethod] = useState<string>('KBZ PAY');
  const [depositAmountStr, setDepositAmountStr] = useState<string>('');
  const [paymentTransferRef, setPaymentTransferRef] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Inline feedback & confirmation modals (zero window.alert / window.confirm)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmCancelTarget, setConfirmCancelTarget] = useState<any | null>(null);
  const [paymentModalTarget, setPaymentModalTarget] = useState<any | null>(null);
  const [modalPayStatus, setModalPayStatus] = useState<'deposit_only' | 'paid_in_full'>('paid_in_full');
  const [modalPayMethod, setModalPayMethod] = useState<string>('KBZ PAY');
  const [modalDepositStr, setModalDepositStr] = useState<string>('');
  const [modalTransferRef, setModalTransferRef] = useState<string>('');

  useEffect(() => {
    if (visibleTherapists.length > 0 && !visibleTherapists.some((t) => t.name === therapist1)) {
      setTherapist1(visibleTherapists[0].name);
    }
  }, [visibleTherapists, therapist1]);

  // Auto-switch service category tab when choosing Hotel / Home Outcall
  const hotelCategoryId = useMemo(() => {
    const found = (appData?.categories || []).find((c) => {
      const cid = String(c.id || '').toLowerCase();
      const ct = String(c.title || '').toLowerCase();
      return cid === 'hotel' || cid.includes('outcall') || ct.includes('hotel') || ct.includes('home');
    });
    return found?.id || 'all';
  }, [appData?.categories]);

  const handleSelectServiceLocation = (loc: 'in_spa' | 'hotel' | 'home') => {
    setServiceLocation(loc);
    if (loc === 'hotel' || loc === 'home') {
      if (hotelCategoryId !== 'all') setSelectedCategoryId(hotelCategoryId);
      // Outcall bookings usually take deposit or full transfer
      if (paymentMethod === 'Cash') setPaymentMethod(paymentOptions.find((p) => p !== 'Cash') || 'KBZ PAY');
    } else {
      setSelectedCategoryId('all');
    }
  };

  const isOutcallMode = serviceLocation === 'hotel' || serviceLocation === 'home';

  const isFourHandsSelected = useMemo(
    () => selectedItems.some((i) => i.name.toLowerCase().includes('four hands')),
    [selectedItems]
  );

  const totalAmount = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.price * item.qty, 0),
    [selectedItems]
  );

  const totalDurationMins = useMemo(
    () =>
      selectedItems.reduce((sum, item) => sum + (item.durationMins > 0 ? item.durationMins * item.qty : 0), 0) ||
      (isOutcallMode ? 100 : 60),
    [selectedItems, isOutcallMode]
  );

  const fixedPackageRange = useMemo(() => getFixedPackageRange(selectedItems), [selectedItems]);

  // Payment math
  const parsedDeposit = useMemo(() => {
    if (paymentStatus === 'paid_in_full') return totalAmount;
    if (paymentStatus === 'unpaid') return 0;
    const raw = Number(depositAmountStr.replace(/[^0-9]/g, '')) || 0;
    return Math.max(0, Math.min(totalAmount, raw));
  }, [paymentStatus, depositAmountStr, totalAmount]);

  const balanceDue = useMemo(() => Math.max(0, totalAmount - parsedDeposit), [totalAmount, parsedDeposit]);

  // Auto-suggest 50% deposit when switching to deposit_only if empty
  useEffect(() => {
    if (paymentStatus === 'deposit_only' && totalAmount > 0 && !depositAmountStr) {
      setDepositAmountStr(String(Math.round(totalAmount / 2)));
    }
  }, [paymentStatus, totalAmount, depositAmountStr]);

  // Availability engine (EXACT same rules as Customer App Dashboard & Booking System!)
  const t1Availability = useMemo(
    () => getTherapistBlockedSlotsForDate(allBookings, therapist1, bookingDate, true),
    [allBookings, therapist1, bookingDate]
  );

  const t2Availability = useMemo(
    () =>
      isFourHandsSelected && therapist2
        ? getTherapistBlockedSlotsForDate(allBookings, therapist2, bookingDate, true)
        : { blocked: new Set<string>(), bookedOnly: new Set<string>(), slotMeta: new Map<string, any>() },
    [allBookings, isFourHandsSelected, therapist2, bookingDate]
  );

  const neededSlotsCount = useMemo(() => {
    if (fixedPackageRange) {
      const sIdx = BOOKING_TIME_SLOTS.indexOf(fixedPackageRange.start);
      let eIdx = BOOKING_TIME_SLOTS.indexOf(fixedPackageRange.end);
      if (fixedPackageRange.nextDay || eIdx === -1 || eIdx <= sIdx) eIdx = BOOKING_TIME_SLOTS.length;
      return Math.max(1, eIdx - Math.max(0, sIdx));
    }
    return Math.max(1, Math.ceil(totalDurationMins / 30));
  }, [fixedPackageRange, totalDurationMins]);

  // Compute slots that would be covered by current selection
  const proposedCoveredSlots = useMemo(() => {
    const startSlot = fixedPackageRange ? fixedPackageRange.start : selectedTimeSlot;
    const sIdx = BOOKING_TIME_SLOTS.indexOf(startSlot);
    if (sIdx === -1) return [];
    return BOOKING_TIME_SLOTS.slice(sIdx, Math.min(BOOKING_TIME_SLOTS.length, sIdx + neededSlotsCount));
  }, [fixedPackageRange, selectedTimeSlot, neededSlotsCount]);

  // Conflict check against BOTH Online Bookings and Walk-in Bookings!
  const conflictDetails = useMemo(() => {
    for (const slot of proposedCoveredSlots) {
      if (t1Availability.blocked.has(slot)) {
        const meta = t1Availability.slotMeta.get(slot);
        return {
          therapist: therapist1,
          slot,
          isBuffer: Boolean(meta?.__isBuffer),
          booking: meta
        };
      }
      if (isFourHandsSelected && therapist2 && t2Availability.blocked.has(slot)) {
        const meta = t2Availability.slotMeta.get(slot);
        return {
          therapist: therapist2,
          slot,
          isBuffer: Boolean(meta?.__isBuffer),
          booking: meta
        };
      }
    }
    return null;
  }, [proposedCoveredSlots, t1Availability, t2Availability, therapist1, therapist2, isFourHandsSelected]);

  // Quick therapist daily summary for dropdown labels
  const therapistStatusSummary = useMemo(() => {
    const map: Record<string, { bookingsCount: number; isInService: boolean }> = {};
    for (const t of visibleTherapists) {
      let count = 0;
      let inSrv = false;
      for (const b of allBookings) {
        if (!b || b.status === 'cancelled' || b.status === 'completed' || b.date !== bookingDate) continue;
        if (bookingMatchesTherapist(b.therapist, t.name)) {
          count++;
          if (b.status === 'in_progress') inSrv = true;
        }
      }
      map[t.name] = { bookingsCount: count, isInService: inSrv };
    }
    return map;
  }, [visibleTherapists, allBookings, bookingDate]);

  // Filter time slots by period
  const slotsInCurrentPeriod = useMemo(() => {
    return BOOKING_TIME_SLOTS.filter((slot) => {
      const mins = parseTimeTextToMinutes(slot) ?? 0;
      if (timePeriod === 'morning') return mins >= 360 && mins < 720; // 6:00 AM - 11:30 AM
      if (timePeriod === 'afternoon') return mins >= 720 && mins < 1080; // 12:00 PM - 5:30 PM
      return mins >= 1080; // 6:00 PM - 11:00 PM
    });
  }, [timePeriod]);

  const nowMinutesToday = useMemo(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  }, []);

  const computedEndTimeLabel = useMemo(() => {
    if (fixedPackageRange) return fixedPackageRange.label;
    const startMins = parseTimeTextToMinutes(selectedTimeSlot);
    if (startMins === null) return selectedTimeSlot;
    const endMins = startMins + totalDurationMins;
    const nextDay = endMins >= 1440;
    return `${selectedTimeSlot} – ${formatMinutesTo12Hr(endMins)}${nextDay ? ' (+1d)' : ''}`;
  }, [fixedPackageRange, selectedTimeSlot, totalDurationMins]);

  // Filtered service catalog
  const filteredCatalogItems = useMemo(() => {
    const cats = appData?.categories || [];
    const q = serviceSearch.trim().toLowerCase();
    const list: Array<{ id: string; name: string; duration?: string; price: number; categoryTitle: string; isOutcallCat: boolean }> = [];
    for (const cat of cats) {
      if (selectedCategoryId !== 'all' && cat.id !== selectedCategoryId) continue;
      const cid = String(cat.id || '').toLowerCase();
      const ct = String(cat.title || '').toLowerCase();
      const isOutcallCat = cid === 'hotel' || cid.includes('outcall') || ct.includes('hotel') || ct.includes('home');
      for (const item of cat.items || []) {
        if (q && !item.name.toLowerCase().includes(q) && !ct.includes(q)) continue;
        list.push({
          id: item.id,
          name: item.name,
          duration: item.duration,
          price: Number(item.price) || 0,
          categoryTitle: cat.title,
          isOutcallCat
        });
      }
    }
    return list;
  }, [appData?.categories, selectedCategoryId, serviceSearch]);

  const handleAddItem = (item: { id?: string; name: string; durationMins: number; price: number; isOutcallItem?: boolean }) => {
    setSelectedItems((prev) => {
      const existing = prev.find((x) => x.name === item.name);
      if (existing) {
        return prev.map((x) => (x.name === item.name ? { ...x, qty: x.qty + 1 } : x));
      }
      return [...prev, { ...item, qty: 1 }];
    });
    // If user picked an Outcall catalog service while still in In-Spa mode, smartly switch to Hotel Service
    if (item.isOutcallItem && serviceLocation === 'in_spa') {
      setServiceLocation('hotel');
    }
  };

  const handleUpdateQty = (idx: number, delta: number) => {
    setSelectedItems((prev) =>
      prev
        .map((it, i) => (i === idx ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (selectedItems.length === 0) {
      setFeedback({ type: 'error', text: 'ကျေးဇူးပြု၍ အနည်းဆုံး Service (၁) ခု ရွေးချယ်ပေးပါ။' });
      return;
    }
    if (isOutcallMode && !outcallAddress.trim()) {
      setFeedback({
        type: 'error',
        text: serviceLocation === 'hotel'
          ? 'Hotel အမည် နှင့် အခန်းနံပါတ် ထည့်သွင်းပေးပါ။'
          : 'အိမ်လိပ်စာအပြည့်အစုံ ထည့်သွင်းပေးပါ။'
      });
      return;
    }
    if (paymentStatus === 'deposit_only' && (parsedDeposit <= 0 || parsedDeposit >= totalAmount)) {
      setFeedback({
        type: 'error',
        text: 'စရံပမာဏသည် 0 Ks ထက်ကြီးပြီး စုစုပေါင်းကျသင့်ငွေအောက် ဖြစ်ရပါမည်။ (အပြည့်လွှဲပါက Full Paid ရွေးပါ)'
      });
      return;
    }
    if (conflictDetails) {
      setFeedback({
        type: 'error',
        text: `${conflictDetails.therapist} သည် ${conflictDetails.slot} တွင် အခြားဘိုကင်နှင့် ထပ်နေပါသည်။ အခြားအချိန် သို့မဟုတ် အခြား Therapist ပြောင်းရွေးပေးပါ။`
      });
      return;
    }

    const combinedTherapist =
      isFourHandsSelected && therapist2 && therapist2 !== therapist1
        ? `${therapist1} & ${therapist2}`
        : therapist1;

    const finalTimeValue = fixedPackageRange ? fixedPackageRange.label : selectedTimeSlot;

    const result = await onCreateBooking({
      customerName: customerName.trim() || (isOutcallMode ? 'Outcall Phone Guest' : 'Walk-in Guest'),
      customerPhone: customerPhone.trim(),
      serviceLocation,
      outcallAddress: isOutcallMode ? outcallAddress.trim() : '',
      outcallLocationNote: isOutcallMode ? outcallLocationNote.trim() : '',
      date: bookingDate,
      time: finalTimeValue,
      therapist: combinedTherapist,
      items: selectedItems,
      totalAmount,
      totalDurationMins,
      paymentStatus,
      paymentMethod,
      depositPaid: parsedDeposit,
      balanceDue,
      paymentTransferRef: paymentTransferRef.trim(),
      notes: notes.trim()
    });

    if (result.ok) {
      setFeedback({
        type: 'success',
        text: `ဘိုကင် (${result.invoiceNo}) မှတ်သားပြီးပါပြီ — Customer App Dashboard နှင့် Booking System တွင် ${combinedTherapist} အား ချက်ချင်း Blocked လုပ်ပြီး Telegram Noti ပို့ပြီးပါပြီ။`
      });
      setCustomerName('');
      setCustomerPhone('');
      setOutcallAddress('');
      setOutcallLocationNote('');
      setSelectedItems([]);
      setDepositAmountStr('');
      setPaymentTransferRef('');
      setNotes('');
      setPaymentStatus('unpaid');
      setMobilePane('list');
    } else {
      setFeedback({ type: 'error', text: result.error || 'ဘိုကင်သိမ်းဆည်းရာတွင် အမှားရှိနေပါသည်။' });
    }
  };

  // Summary metrics
  const metrics = useMemo(() => {
    let waiting = 0;
    let inService = 0;
    let outcallCount = 0;
    let totalDue = 0;
    for (const b of activeWalkInBookings) {
      if (b.status === 'in_progress') inService++;
      else waiting++;
      if (isHotelOrHomeServiceBooking(b, appData || undefined)) outcallCount++;
      if (b.paymentStatus === 'deposit_only') totalDue += Number(b.balanceDue) || 0;
      else if (b.paymentStatus === 'unpaid') totalDue += Number(b.totalPrice) || 0;
    }
    return { waiting, inService, outcallCount, totalDue };
  }, [activeWalkInBookings, appData]);

  const filteredActiveBookings = useMemo(() => {
    return activeWalkInBookings.filter((b) => {
      if (listFilter === 'waiting') return b.status !== 'in_progress';
      if (listFilter === 'in_service') return b.status === 'in_progress';
      if (listFilter === 'outcall') return isHotelOrHomeServiceBooking(b, appData || undefined);
      if (listFilter === 'due') {
        return (
          b.paymentStatus === 'unpaid' ||
          (b.paymentStatus === 'deposit_only' && Number(b.balanceDue) > 0)
        );
      }
      return true;
    });
  }, [activeWalkInBookings, listFilter, appData]);

  const openPaymentModal = (booking: any) => {
    const total = Number(booking.totalPrice) || 0;
    const existingDep = Number(booking.depositPaid) || 0;
    setPaymentModalTarget(booking);
    setModalPayStatus('paid_in_full');
    setModalPayMethod((booking.paymentMethod || 'KBZ PAY').split('(')[0].trim());
    setModalDepositStr(existingDep > 0 ? String(existingDep) : String(Math.round(total / 2)));
    setModalTransferRef(booking.paymentTransferRef || '');
  };

  const handleConfirmPaymentUpdate = async () => {
    if (!paymentModalTarget) return;
    const total = Number(paymentModalTarget.totalPrice) || 0;
    const dep =
      modalPayStatus === 'paid_in_full'
        ? total
        : Math.max(0, Math.min(total, Number(modalDepositStr.replace(/[^0-9]/g, '')) || 0));
    const bal = Math.max(0, total - dep);
    const finalStatus: 'deposit_only' | 'paid_in_full' = bal === 0 ? 'paid_in_full' : 'deposit_only';

    const res = await onUpdatePayment({
      booking: paymentModalTarget,
      paymentStatus: finalStatus,
      paymentMethod: modalPayMethod,
      depositPaid: dep,
      balanceDue: bal,
      paymentTransferRef: modalTransferRef.trim()
    });

    if (res.ok) {
      setFeedback({
        type: 'success',
        text:
          finalStatus === 'paid_in_full'
            ? `ငွေအပြည့် (${formatPrice(total)} · ${modalPayMethod}) လက်ခံမှတ်သားပြီးပါပြီ။`
            : `စရံ ${formatPrice(dep)} (${modalPayMethod}) မှတ်သားပြီး ကျန်ငွေ ${formatPrice(bal)} ကျန်ရှိပါသည်။`
      });
      setPaymentModalTarget(null);
    } else {
      setFeedback({ type: 'error', text: res.error || 'ငွေပေးချေမှု ပြင်ဆင်ရာတွင် အမှားရှိနေပါသည်။' });
    }
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
      {/* Top Header Strip — Clean Unboxed Metadata */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#123524] tracking-tight">
              Phone, Walk-in & Outcall Booking Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ဆိုင်တွင်း Walk-in နှင့် Hotel / Home Outcall ဖုန်းဆက်ဘိုကင်များကို တစ်နေရာတည်းမှ မှတ်သားပြီး Customer App နှင့် Real-Time ချိတ်ဆက်ထားသည်
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              Pending Voucher <strong className="text-amber-700">{metrics.waiting}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              In-Service <strong className="text-emerald-700">{metrics.inService}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Outcall <strong className="text-blue-700">{metrics.outcallCount}</strong>
            </span>
            {metrics.totalDue > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  Due <strong className="text-rose-700">{formatPrice(metrics.totalDue)}</strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Mobile Segmented Switcher (Hidden on Desktop lg:) */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl lg:hidden">
          <button
            type="button"
            onClick={() => setMobilePane('create')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap ${
              mobilePane === 'create'
                ? 'bg-[#123524] text-[#D4AF37] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ဘိုကင်အသစ် မှတ်ရန်
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('list')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap tabular-nums ${
              mobilePane === 'list'
                ? 'bg-[#123524] text-[#D4AF37] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            လက်ရှိဘိုကင်စာရင်း ({activeWalkInBookings.length})
          </button>
        </div>

        {/* Inline Feedback Banner */}
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-start justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {feedback.type === 'success' ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 text-slate-500 hover:text-slate-900 shrink-0"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: CREATE PHONE / WALK-IN / OUTCALL BOOKING */}
        <form
          onSubmit={handleSubmit}
          className={`lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-5 ${
            mobilePane === 'create' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Step 1: Service Location Selector (In-Spa | Hotel | Home) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#123524]">
                1. ဝန်ဆောင်မှုနေရာ ရွေးချယ်ရန်
              </label>
              <span className="text-[11px] text-slate-400">
                {isOutcallMode ? 'Outcall Workflow (4-Stage GPS)' : 'In-Spa Shop Room'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
              {[
                { id: 'in_spa' as const, label: 'ဆိုင်တွင်း', sub: 'In-Spa', Icon: Store },
                { id: 'hotel' as const, label: 'ဟိုတယ်', sub: 'Hotel', Icon: Building2 },
                { id: 'home' as const, label: 'အိမ်တိုင်ရာရောက်', sub: 'Home', Icon: Home }
              ].map(({ id, label, sub, Icon }) => {
                const active = serviceLocation === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectServiceLocation(id)}
                    className={`min-h-[52px] px-2 py-2 rounded-lg transition flex flex-col items-center justify-center gap-0.5 ${
                      active
                        ? 'bg-[#123524] text-[#D4AF37] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-bold leading-tight truncate max-w-full">{label}</span>
                    <span className={`text-[10px] leading-none ${active ? 'text-[#D4AF37]/80' : 'text-slate-400'}`}>
                      {sub}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Outcall Address Fields */}
            {isOutcallMode && (
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                  <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    {serviceLocation === 'hotel'
                      ? 'Hotel အမည် နှင့် အခန်းနံပါတ် (မဖြစ်မနေထည့်ပါ)'
                      : 'အိမ်လိပ်စာအပြည့်အစုံ (မဖြစ်မနေထည့်ပါ)'}
                  </span>
                </div>
                <input
                  type="text"
                  value={outcallAddress}
                  onChange={(e) => setOutcallAddress(e.target.value)}
                  placeholder={
                    serviceLocation === 'hotel'
                      ? 'ဥပမာ - PullMan Hotel, Room 408 (64 St)'
                      : 'ဥပမာ - ၃၃ လမ်း၊ ၆၅ x ၆၆ ကြား၊ ချမ်းအေးသာစံမြို့နယ်'
                  }
                  className="w-full min-h-[44px] px-3 py-2.5 bg-white rounded-xl border border-blue-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#123524]"
                />
                <input
                  type="text"
                  value={outcallLocationNote}
                  onChange={(e) => setOutcallLocationNote(e.target.value)}
                  placeholder="လမ်းညွှန် / Google Map Link / Taxi မှတ်ချက် (Optional)"
                  className="w-full min-h-[44px] px-3 py-2 bg-white rounded-xl border border-blue-200/70 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#123524]"
                />
              </div>
            )}
          </div>

          <hr className="border-slate-100" />

          {/* Step 2: Guest Info & Therapist */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-[#123524]">
              2. ဧည့်သည်အချက်အလက် နှင့် တာဝန်ကျ Therapist
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">ဧည့်သည်အမည်</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={isOutcallMode ? 'Outcall Phone Guest' : 'Walk-in Guest'}
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-[#123524]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">ဖုန်းနံပါတ်</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    inputMode="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="09xxxxxxxxx"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 tabular-nums focus:outline-none focus:border-[#123524]"
                  />
                </div>
              </div>
            </div>

            <div className={`grid grid-cols-1 ${isFourHandsSelected ? 'sm:grid-cols-2' : ''} gap-3`}>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  တာဝန်ကျ Therapist {isFourHandsSelected ? '#1' : ''}
                </label>
                <select
                  value={therapist1}
                  onChange={(e) => setTherapist1(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#123524] focus:outline-none focus:border-[#123524]"
                >
                  {visibleTherapists.map((t) => {
                    const st = therapistStatusSummary[t.name];
                    const suffix = st?.isInService
                      ? ' — In-Service Now'
                      : st?.bookingsCount
                      ? ` — ${st.bookingsCount} booking(s) on date`
                      : ' — Free';
                    return (
                      <option key={t.id} value={t.name}>
                        {t.name}{suffix}
                      </option>
                    );
                  })}
                </select>
              </div>

              {isFourHandsSelected && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Therapist #2 (Four Hands)
                  </label>
                  <select
                    value={therapist2}
                    onChange={(e) => setTherapist2(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#123524] focus:outline-none focus:border-[#123524]"
                  >
                    <option value="">— Select 2nd Therapist —</option>
                    {visibleTherapists
                      .filter((t) => t.name !== therapist1)
                      .map((t) => {
                        const st = therapistStatusSummary[t.name];
                        const suffix = st?.isInService
                          ? ' — In-Service'
                          : st?.bookingsCount
                          ? ` — ${st.bookingsCount} booking(s)`
                          : ' — Free';
                        return (
                          <option key={t.id} value={t.name}>
                            {t.name}{suffix}
                          </option>
                        );
                      })}
                  </select>
                </div>
              )}
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Step 3: Upgraded Mobile-Friendly Date & Time Slot Picker */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#123524]">
                3. နေ့ရက် နှင့် ချိန်းဆိုချိန် ရွေးချယ်ရန်
              </label>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                {formatDisplayDate(bookingDate)} · {computedEndTimeLabel}
              </span>
            </div>

            {/* Quick Date Chips + Full-Width Native Calendar Input */}
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'ယနေ့', sub: 'Today', val: todayStr },
                  { label: 'မနက်ဖြန်', sub: 'Tmrw', val: tomorrowStr },
                  { label: '+၂ ရက်', sub: dayPlus2Str.slice(5), val: dayPlus2Str },
                  { label: '+၃ ရက်', sub: dayPlus3Str.slice(5), val: dayPlus3Str }
                ].map((d) => {
                  const active = bookingDate === d.val;
                  return (
                    <button
                      key={d.val}
                      type="button"
                      onClick={() => setBookingDate(d.val)}
                      className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-center transition flex flex-col items-center justify-center ${
                        active
                          ? 'bg-[#123524] border-[#123524] text-[#D4AF37]'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-xs font-bold whitespace-nowrap">{d.label}</span>
                      <span className={`text-[10px] tabular-nums ${active ? 'text-[#D4AF37]/80' : 'text-slate-400'}`}>
                        {d.sub}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-[#123524]"
                />
              </div>
            </div>

            {/* Time Slot Selector (Handles Fixed Outcall Packages OR Interactive 30-Min Slot Grid) */}
            {fixedPackageRange ? (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Fixed Package Schedule: {fixedPackageRange.label}</span>
                </div>
                <span className="text-[11px] text-amber-800 font-semibold tabular-nums whitespace-nowrap">
                  {Math.round(totalDurationMins / 60)} Hrs
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Period Segmented Control */}
                <div className="flex items-center justify-between gap-2">
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl flex-1">
                    {[
                      { id: 'morning' as const, label: 'မနက် (6-11:30)' },
                      { id: 'afternoon' as const, label: 'နေ့လယ် (12-5:30)' },
                      { id: 'evening' as const, label: 'ညနေ/ည (6-11)' }
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setTimePeriod(p.id)}
                        className={`min-h-[38px] px-2 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                          timePeriod === p.id
                            ? 'bg-white text-[#123524] shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Slot Grid */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {slotsInCurrentPeriod.map((slot) => {
                    const slotMins = parseTimeTextToMinutes(slot) ?? 0;
                    const isPast = bookingDate === todayStr && slotMins < nowMinutesToday - 15;
                    if (isPast && !showPastSlots) return null;

                    const isBlockedT1 = t1Availability.blocked.has(slot);
                    const isBlockedT2 = isFourHandsSelected && therapist2 ? t2Availability.blocked.has(slot) : false;
                    const isBlocked = isBlockedT1 || isBlockedT2;
                    const isBookedCore =
                      t1Availability.bookedOnly.has(slot) ||
                      (isFourHandsSelected && therapist2 ? t2Availability.bookedOnly.has(slot) : false);

                    const isSelectedStart = selectedTimeSlot === slot;
                    const isInProposedRange = !isSelectedStart && proposedCoveredSlots.includes(slot);

                    return (
                      <button
                        key={slot}
                        type="button"
                        disabled={isBlocked}
                        onClick={() => setSelectedTimeSlot(slot)}
                        className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-center transition flex flex-col items-center justify-center tabular-nums ${
                          isBlocked
                            ? 'bg-rose-50 border-rose-200 text-rose-400 cursor-not-allowed'
                            : isSelectedStart
                            ? 'bg-[#123524] border-[#123524] text-[#D4AF37] shadow-xs'
                            : isInProposedRange
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : isPast
                            ? 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300'
                            : 'bg-white border-slate-200 text-slate-800 hover:border-[#123524]'
                        }`}
                      >
                        <span className="text-xs font-bold whitespace-nowrap">{slot}</span>
                        {isBlocked ? (
                          <span className="text-[9px] font-bold text-rose-500 leading-none mt-0.5">
                            {isBookedCore ? 'Busy' : 'Rest'}
                          </span>
                        ) : isSelectedStart ? (
                          <span className="text-[9px] font-semibold text-[#D4AF37]/85 leading-none mt-0.5">
                            Start
                          </span>
                        ) : isInProposedRange ? (
                          <span className="text-[9px] font-semibold text-emerald-700 leading-none mt-0.5">
                            In Session
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {bookingDate === todayStr && (
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span>Busy / Rest = Customer App & POS တွင် ဘိုကင်ရှိပြီး</span>
                    <button
                      type="button"
                      onClick={() => setShowPastSlots((v) => !v)}
                      className="font-semibold text-[#123524] underline underline-offset-2"
                    >
                      {showPastSlots ? 'အချိန်ကျော်များ ဖျောက်ရန်' : 'အချိန်ကျော်ပြီးသားများ ပြရန်'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Real-Time Conflict Warning OR Sync Confirmation */}
            {conflictDetails ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    အချိန်ထပ်နေပါသည် — {conflictDetails.therapist} ({conflictDetails.slot})
                  </div>
                  <div className="text-[11px] text-rose-700 mt-0.5">
                    {conflictDetails.isBuffer
                      ? 'အခြားဘိုကင်၏ ၃၀ မိနစ် နားချိန် (Rest Buffer) နှင့် ထပ်နေပါသည်။'
                      : `ရှိပြီးသားဘိုကင်: ${conflictDetails.booking?.service || 'Booking'} (${conflictDetails.booking?.time || ''})`}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[11px] text-emerald-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  သိမ်းဆည်းပြီးသည်နှင့် <strong>Customer App Dashboard</strong> နှင့် <strong>Online Booking</strong> တွင်{' '}
                  <strong>{therapist1}</strong> အား <strong>{computedEndTimeLabel}</strong> (+30m rest) ချက်ချင်း <strong>Busy / Blocked</strong> ဖြစ်သွားပါမည်။
                </span>
              </div>
            )}
          </div>

          <hr className="border-slate-100" />

          {/* Step 4: Service Selection & Quick Add-ons */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#123524]">
                4. ဝန်ဆောင်မှု နှင့် အပိုပစ္စည်းများ ရွေးချယ်ရန်
              </label>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {selectedItems.reduce((s, i) => s + i.qty, 0)} selected · {totalDurationMins} mins
              </span>
            </div>

            {/* Category Filter Tabs (Scrollable Horizontal) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  selectedCategoryId === 'all'
                    ? 'bg-[#123524] text-[#D4AF37]'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                All Services
              </button>
              {(appData?.categories || []).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                    selectedCategoryId === cat.id
                      ? 'bg-[#123524] text-[#D4AF37]'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat.title}
                </button>
              ))}
            </div>

            {/* Search Service */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="ဝန်ဆောင်မှု အမည်ရှာရန်..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-[#123524]"
              />
            </div>

            {/* Service List */}
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
              {filteredCatalogItems.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  ဝန်ဆောင်မှု မတွေ့ရှိပါ
                </div>
              ) : (
                filteredCatalogItems.map((srv) => {
                  const mins = parseServiceDurationMinutes(srv.name, srv.duration);
                  const fullTitle = `${srv.name}${srv.duration ? ` (${srv.duration})` : ''}`;
                  const inCart = selectedItems.find((x) => x.name === fullTitle);
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() =>
                        handleAddItem({
                          id: srv.id,
                          name: fullTitle,
                          durationMins: mins,
                          price: srv.price,
                          isOutcallItem: srv.isOutcallCat
                        })
                      }
                      className={`w-full min-h-[48px] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition ${
                        inCart ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#123524] truncate">{fullTitle}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {srv.categoryTitle} · {mins} mins
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-[#123524] tabular-nums">
                          {formatPrice(srv.price)}
                        </span>
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                            inCart
                              ? 'bg-[#123524] text-[#D4AF37]'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {inCart ? inCart.qty : <Plus className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Quick Add-ons (VVIP hidden in Outcall mode) */}
            {(savedExtraItems.length > 0 || !isOutcallMode) && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  အပိုပစ္စည်းများ ထပ်ပေါင်းရန် (Quick Add)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {!isOutcallMode && (
                    <button
                      type="button"
                      onClick={() =>
                        handleAddItem({
                          name: '+ VVIP Room Upgrade',
                          durationMins: 0,
                          price: 10000
                        })
                      }
                      className="min-h-[42px] px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100/80 border border-amber-200 text-xs font-bold text-[#123524] flex items-center justify-between gap-1"
                    >
                      <span className="truncate">VVIP Room</span>
                      <span className="text-[11px] font-bold text-amber-800 tabular-nums shrink-0">+10,000 Ks</span>
                    </button>
                  )}
                  {savedExtraItems.map((ext) => (
                    <button
                      key={ext.id}
                      type="button"
                      onClick={() =>
                        handleAddItem({
                          id: ext.id,
                          name: ext.name,
                          durationMins: 0,
                          price: ext.price
                        })
                      }
                      className="min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center justify-between gap-1"
                    >
                      <span className="truncate">{ext.name}</span>
                      <span className="text-[11px] font-bold text-slate-600 tabular-nums shrink-0">
                        {formatPrice(ext.price)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Items Summary */}
            {selectedItems.length > 0 && (
              <div className="bg-[#123524] text-white p-3.5 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-[#D4AF37] font-semibold">
                  <span>ရွေးချယ်ထားသော ဝန်ဆောင်မှုများ</span>
                  <span className="tabular-nums">{totalDurationMins} Mins</span>
                </div>
                <div className="space-y-1.5">
                  {selectedItems.map((item, idx) => (
                    <div key={`${item.name}_${idx}`} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate flex-1">{item.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(idx, -1)}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-5 text-center font-bold tabular-nums">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(idx, 1)}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-bold text-[#D4AF37] min-w-[74px] text-right tabular-nums">
                          {formatPrice(item.price * item.qty)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="border-t border-white/15 pt-2 flex justify-between items-center text-sm font-bold">
                  <span>စုစုပေါင်းကျသင့်ငွေ</span>
                  <span className="text-[#D4AF37] tabular-nums">{formatPrice(totalAmount)}</span>
                </div>
              </div>
            )}
          </div>

          <hr className="border-slate-100" />

          {/* Step 5: Complete Payment Mode (Unpaid | Deposit | Full Paid + Channel + Transfer Ref) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#123524] flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-[#D4AF37]" />
                5. ငွေပေးချေမှု အခြေအနေ (စရံ / အပြည့် / မရှင်းရသေး)
              </label>
            </div>

            {/* Payment Status 3-Way Control */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
              {[
                { id: 'unpaid' as const, label: 'မရှင်းရသေး', sub: 'Pay Later' },
                { id: 'deposit_only' as const, label: 'စရံလွှဲပြီး', sub: 'Deposit' },
                { id: 'paid_in_full' as const, label: 'အပြည့်လွှဲပြီး', sub: 'Full Paid' }
              ].map((st) => {
                const active = paymentStatus === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setPaymentStatus(st.id)}
                    className={`min-h-[48px] px-2 py-1.5 rounded-lg transition flex flex-col items-center justify-center ${
                      active
                        ? st.id === 'paid_in_full'
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : st.id === 'deposit_only'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'bg-slate-800 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="text-xs font-bold whitespace-nowrap">{st.label}</span>
                    <span className={`text-[10px] ${active ? 'text-white/80' : 'text-slate-400'}`}>
                      {st.sub}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Deposit Amount Input & Presets */}
            {paymentStatus === 'deposit_only' && (
              <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-amber-950">
                  <span>စရံလွှဲထားသည့် ပမာဏ (Ks)</span>
                  <span className="tabular-nums text-rose-700">
                    ကျန်ငွေ: {formatPrice(balanceDue)}
                  </span>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={totalAmount || undefined}
                  value={depositAmountStr}
                  onChange={(e) => setDepositAmountStr(e.target.value)}
                  placeholder="စရံပမာဏ ရိုက်ထည့်ပါ (ဥပမာ 25000)"
                  className="w-full min-h-[44px] px-3 py-2 bg-white rounded-xl border border-amber-300 text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:border-[#123524]"
                />
                {totalAmount > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: '50%', val: Math.round(totalAmount * 0.5) },
                      { label: '30%', val: Math.round(totalAmount * 0.3) },
                      { label: '20,000 Ks', val: Math.min(20000, totalAmount - 1000) },
                      { label: '50,000 Ks', val: Math.min(50000, totalAmount - 1000) }
                    ]
                      .filter((p) => p.val > 0 && p.val < totalAmount)
                      .map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setDepositAmountStr(String(preset.val))}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100 tabular-nums"
                        >
                          {preset.label}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}

            {/* Payment Channel Picker */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-500">
                {paymentStatus === 'unpaid'
                  ? 'ငွေရှင်းမည့်နည်းလမ်း (Expected Channel)'
                  : 'ငွေလွှဲ / ငွေချေသည့် နည်းလမ်း (ဘာနဲ့လွှဲတာလဲ)'}
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {paymentOptions.map((pm) => {
                  const active = paymentMethod === pm;
                  return (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setPaymentMethod(pm)}
                      className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-xs font-bold transition truncate ${
                        active
                          ? 'bg-[#123524] border-[#123524] text-[#D4AF37]'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {pm}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Transfer Ref / Last 6 Digits (when Digital Transfer + Deposit/Full) */}
            {paymentStatus !== 'unpaid' && paymentMethod !== 'Cash' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  ငွေလွှဲနံပါတ် နောက်ဆုံး ၆ လုံး / Ref (Optional)
                </label>
                <input
                  type="text"
                  value={paymentTransferRef}
                  onChange={(e) => setPaymentTransferRef(e.target.value)}
                  placeholder="ဥပမာ - 849201"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-[#123524]"
                />
              </div>
            )}

            {/* Payment Summary Line */}
            {totalAmount > 0 && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div className="text-slate-600">
                  {paymentStatus === 'paid_in_full' && (
                    <span>
                      အပြည့်လွှဲပြီး · <strong>{paymentMethod}</strong>
                    </span>
                  )}
                  {paymentStatus === 'deposit_only' && (
                    <span>
                      စရံ <strong>{formatPrice(parsedDeposit)}</strong> ({paymentMethod}) · ကျန်ငွေ{' '}
                      <strong className="text-rose-700">{formatPrice(balanceDue)}</strong>
                    </span>
                  )}
                  {paymentStatus === 'unpaid' && (
                    <span>
                      ဆိုင်ရောက် / ဝန်ဆောင်မှုပြီးမှ ရှင်းမည် ({paymentMethod})
                    </span>
                  )}
                </div>
                <strong className="text-[#123524]">{formatPrice(totalAmount)}</strong>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              အထူးမှတ်ချက် (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ဧည့်သည်မှာကြားချက်..."
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#123524]"
            />
          </div>

          {/* Primary Submit CTA */}
          <button
            type="submit"
            disabled={processing || Boolean(conflictDetails)}
            className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#123524] hover:bg-[#194630] disabled:opacity-50 text-[#D4AF37] font-bold text-sm transition flex items-center justify-center gap-2 shadow-sm"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>
              {processing
                ? 'Saving Booking...'
                : isOutcallMode
                ? `Save ${serviceLocation === 'hotel' ? 'Hotel' : 'Home'} Outcall Booking & Sync`
                : 'Save Walk-in Booking & Sync Customer App'}
            </span>
          </button>
        </form>

        {/* RIGHT COLUMN: ACTIVE WALK-IN & OUTCALL PHONE BOOKINGS QUEUE */}
        <div
          className={`lg:col-span-6 space-y-3 ${
            mobilePane === 'list' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Filter Bar */}
          <div className="bg-white p-2 rounded-2xl border border-slate-200 flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'all' as const, label: `All (${activeWalkInBookings.length})` },
              { id: 'waiting' as const, label: `Pending (${metrics.waiting})` },
              { id: 'in_service' as const, label: `In-Service (${metrics.inService})` },
              { id: 'outcall' as const, label: `Outcall (${metrics.outcallCount})` },
              { id: 'due' as const, label: 'Balance Due' }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setListFilter(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition tabular-nums ${
                  listFilter === tab.id
                    ? 'bg-[#123524] text-[#D4AF37]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* List */}
          {filteredActiveBookings.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-1.5">
              <div className="text-sm font-bold text-slate-700">လက်ရှိ ဘိုကင်မရှိသေးပါ</div>
              <p className="text-xs text-slate-400">
                Complete ဖြစ်သွားသော ဘိုကင်များသည် Receipts History သို့ အလိုအလျောက် ရောက်ရှိသွားပါသည်။
              </p>
            </div>
          ) : (
            filteredActiveBookings.map((b) => {
              const isInService = b.status === 'in_progress';
              const isOutcall = isHotelOrHomeServiceBooking(b, appData || undefined);
              const isOverdue =
                isInService && Number(b.expectedEndTimeMillis) > 0 && Date.now() > Number(b.expectedEndTimeMillis);
              const overdueMins = isOverdue
                ? Math.round((Date.now() - Number(b.expectedEndTimeMillis)) / 60000)
                : 0;

              const payStatus: 'unpaid' | 'deposit_only' | 'paid_in_full' =
                b.paymentStatus === 'unpaid'
                  ? 'unpaid'
                  : b.paymentStatus === 'deposit_only' && Number(b.balanceDue) > 0
                  ? 'deposit_only'
                  : 'paid_in_full';

              const locLabel =
                b.serviceLocation === 'hotel'
                  ? 'Hotel Service'
                  : b.serviceLocation === 'home'
                  ? 'Home Service'
                  : isOutcall
                  ? 'Outcall Service'
                  : 'In-Spa';

              const cleanMethod = String(b.paymentMethod || 'Cash').split('(')[0].trim();

              return (
                <div
                  key={b.id}
                  className={`bg-white p-4 rounded-2xl border space-y-3 transition ${
                    isOverdue
                      ? 'border-rose-400 bg-rose-50/20'
                      : isInService
                      ? 'border-emerald-300'
                      : 'border-slate-200'
                  }`}
                >
                  {/* Top Row: ID + Clean Metadata + Price */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-mono font-bold text-[#123524]">
                          {b.invoiceNo || b.txId || `WB-${String(b.id).slice(-4).toUpperCase()}`}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={`font-bold ${isOutcall ? 'text-blue-700' : 'text-slate-600'}`}>
                          {locLabel}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={`font-bold ${isInService ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {isInService ? 'In-Service' : 'Pending Voucher'}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 leading-snug">{b.service}</h4>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          Guest: <strong className="text-slate-800">{b.name}</strong>
                        </span>
                        {b.phone && b.phone !== '-' && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <a href={`tel:${b.phone}`} className="text-[#123524] font-semibold underline tabular-nums">
                              {b.phone}
                            </a>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span>
                          Staff: <strong className="text-[#123524]">{b.therapist}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-base font-bold text-[#123524]">{formatPrice(b.totalPrice)}</div>
                      <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                        {formatDisplayDate(b.date)}
                      </div>
                      <div className="text-xs font-bold text-amber-700">{b.time}</div>
                    </div>
                  </div>

                  {/* Outcall Stage Badge & Address Block */}
                  {(isOutcall || b.outcallAddress) && (
                    <div className="space-y-1.5">
                      {isInService && renderOutcallBadge(b)}
                      {b.outcallAddress && (
                        <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/70 text-xs text-blue-950 flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="font-semibold">{b.outcallAddress}</div>
                            {b.outcallLocationNote && (
                              <div className="text-[11px] text-blue-700 mt-0.5">{b.outcallLocationNote}</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Payment Breakdown Strip */}
                  <div
                    className={`p-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums ${
                      payStatus === 'paid_in_full'
                        ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                        : payStatus === 'deposit_only'
                        ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <Wallet className="w-3.5 h-3.5 shrink-0" />
                      {payStatus === 'paid_in_full' ? (
                        <span>
                          <strong>အပြည့်ရှင်းပြီး</strong> · {cleanMethod}
                          {b.paymentTransferRef ? ` · Ref ${b.paymentTransferRef}` : ''}
                        </span>
                      ) : payStatus === 'deposit_only' ? (
                        <span>
                          <strong>စရံ: {formatPrice(b.depositPaid)}</strong> ({cleanMethod}) ·{' '}
                          <strong className="text-rose-700">ကျန်ငွေ: {formatPrice(b.balanceDue)}</strong>
                          {b.paymentTransferRef ? ` · Ref ${b.paymentTransferRef}` : ''}
                        </span>
                      ) : (
                        <span>
                          <strong>မရှင်းရသေး (Pay Later)</strong> · ရှင်းရန်: {formatPrice(b.totalPrice)} ({cleanMethod})
                        </span>
                      )}
                    </div>

                    {payStatus !== 'paid_in_full' && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(b)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-[11px] font-bold text-[#123524] hover:bg-slate-100 whitespace-nowrap flex items-center gap-1"
                      >
                        <span>{payStatus === 'deposit_only' ? 'ကျန်ငွေကောက်ရန်' : 'ငွေရှင်း/စရံမှတ်ရန်'}</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {b.specialRequest && (
                    <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg">
                      မှတ်ချက်: {b.specialRequest}
                    </div>
                  )}

                  {isOverdue && (
                    <div className="px-3 py-2 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs font-bold tabular-nums">
                      သတ်မှတ်ချိန်ထက် (+{overdueMins} မိနစ်) ကျော်လွန်နေပါပြီ (၁၀ မိနစ်တစ်ခါ Telegram Remind ပို့နေပါသည်)
                    </div>
                  )}

                  {/* Actions Row */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    {!isInService && (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelTarget(b)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}

                    {!isInService ? (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={async () => {
                          const r = await onIssueVoucherAndClockIn(b);
                          if (!r.ok && r.error) setFeedback({ type: 'error', text: r.error });
                        }}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123524] hover:bg-[#194630] text-[#D4AF37] text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <Printer className="w-4 h-4 shrink-0" />
                        <span>{isOutcall ? 'ဘောင်ချာထုတ် & Dispatch Outcall' : 'ဘောင်ချာထုတ် & Start Clock-In'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await onCompleteBooking(b);
                          if (!r.ok && r.error) setFeedback({ type: 'error', text: r.error });
                        }}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <CheckCircle className="w-4 h-4 shrink-0" />
                        <span>Clock Out & Complete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Inline Cancel Confirmation Modal */}
      {confirmCancelTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmCancelTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">ဘိုကင်ဖျက်သိမ်းရန် အတည်ပြုပါ</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong>{confirmCancelTarget.invoiceNo || confirmCancelTarget.txId}</strong> ({confirmCancelTarget.name} ·{' '}
                {confirmCancelTarget.therapist}) ကို ဖျက်သိမ်းပါက Customer App တွင် ၎င်းအချိန်ကို ပြန်လည်ဖွင့်ပေးပြီး Telegram Cancel Noti ပို့ပါမည်။
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                မဖျက်တော့ပါ
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmCancelTarget;
                  setConfirmCancelTarget(null);
                  const res = await onCancelBooking(target);
                  if (res.ok) {
                    setFeedback({
                      type: 'success',
                      text: `ဘိုကင် (${target.invoiceNo || target.txId}) ကို ဖျက်သိမ်းပြီး Customer App အချိန်ကို ပြန်ဖွင့်ပေးပြီးပါပြီ။`
                    });
                  } else {
                    setFeedback({ type: 'error', text: res.error || 'ဖျက်သိမ်းရာတွင် အမှားရှိနေပါသည်။' });
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                ဖျက်သိမ်းမည်
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collect Payment / Update Deposit Modal */}
      {paymentModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPaymentModalTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#123524]">ငွေပေးချေမှု မှတ်သားရန်</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {paymentModalTarget.name} · စုစုပေါင်း {formatPrice(paymentModalTarget.totalPrice)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalTarget(null)}
                className="p-2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setModalPayStatus('paid_in_full')}
                className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                  modalPayStatus === 'paid_in_full' ? 'bg-emerald-700 text-white' : 'text-slate-600'
                }`}
              >
                အပြည့်ရှင်းပြီး (Full Paid)
              </button>
              <button
                type="button"
                onClick={() => setModalPayStatus('deposit_only')}
                className={`min-h-[42px] rounded-lg text-xs font-bold transition ${
                  modalPayStatus === 'deposit_only' ? 'bg-amber-600 text-white' : 'text-slate-600'
                }`}
              >
                စရံလွှဲပြီး (Deposit)
              </button>
            </div>

            {modalPayStatus === 'deposit_only' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">စရံပမာဏ (Ks)</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={modalDepositStr}
                  onChange={(e) => setModalDepositStr(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">ငွေချေနည်းလမ်း</label>
              <div className="grid grid-cols-3 gap-1.5">
                {paymentOptions.map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setModalPayMethod(pm)}
                    className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-xs font-bold truncate ${
                      modalPayMethod === pm
                        ? 'bg-[#123524] border-[#123524] text-[#D4AF37]'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>

            {modalPayMethod !== 'Cash' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Transfer Ref / Last 6 Digits (Optional)
                </label>
                <input
                  type="text"
                  value={modalTransferRef}
                  onChange={(e) => setModalTransferRef(e.target.value)}
                  placeholder="849201"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPaymentModalTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={handleConfirmPaymentUpdate}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123524] text-[#D4AF37] text-xs font-bold"
              >
                သိမ်းဆည်းမည်
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
