import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import './App.css';

interface Seat {
  id: string;
  seatNumber: string;
  status: 'AVAILABLE' | 'LOCKED' | 'BOOKED';
  price: number;
  lockExpiresAt: string | null;
}

interface Checkout {
  seat: Seat;
  bookingId: string;
  paymentIntentId: string;
  expiresAt: string;
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
}

interface MyBooking {
  id: string;
  seatId: string;
  status: 'CONFIRMED';
  seat?: { seatNumber: string };
  event?: { name: string };
  amount: string;
}

interface NotificationItem {
  id: string;
  channel: 'EMAIL' | 'SMS';
  title: string;
  message: string;
  previewUrl: string | null;
  createdAt: string;
}

const INVENTORY_API = 'http://localhost:3000';
const BOOKING_API = 'http://localhost:3001';
const EVENT_ID = '2558b2cd-6881-4f29-8105-eff663dc76fc';

export default function App() {
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [accessToken, setAccessToken] = useState(
    () => localStorage.getItem('accessToken') ?? '',
  );
  const [refreshToken, setRefreshToken] = useState(
    () => localStorage.getItem('refreshToken') ?? '',
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('authUser');
    return saved ? (JSON.parse(saved) as AuthUser) : null;
  });
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [activeCheckout, setActiveCheckout] = useState<Checkout | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [myBookings, setMyBookings] = useState<MyBooking[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const addLog = (message: string) => {
    setLogs((current) => [
      `[${new Date().toLocaleTimeString()}] ${message}`,
      ...current.slice(0, 9),
    ]);
  };

  const saveAuth = (result: {
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
  }, logMessage = true) => {
    localStorage.setItem('accessToken', result.accessToken);
    localStorage.setItem('refreshToken', result.refreshToken);
    localStorage.setItem('authUser', JSON.stringify(result.user));
    setAccessToken(result.accessToken);
    setRefreshToken(result.refreshToken);
    setAuthUser(result.user);
    setAuthError('');
    if (logMessage) addLog(`Signed in as ${result.user.email}`);
  };

  const refreshAccessToken = async (): Promise<string | null> => {
    if (!refreshToken) return null;
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const refreshPromise = (async () => {
      try {
        const response = await fetch(`${BOOKING_API}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!response.ok) {
          handleLogout();
          return null;
        }

        const result = await response.json();
        saveAuth(result, false);
        addLog('Session renewed automatically.');
        return result.accessToken as string;
      } catch {
        return null;
      }
    })();

    refreshPromiseRef.current = refreshPromise;
    try {
      return await refreshPromise;
    } finally {
      if (refreshPromiseRef.current === refreshPromise) {
        refreshPromiseRef.current = null;
      }
    }
  };

  const authenticatedFetch = async (
    url: string,
    init: RequestInit = {},
  ): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    let response = await fetch(url, { ...init, headers });

    if (response.status === 401 && refreshToken) {
      const renewedAccessToken = await refreshAccessToken();
      if (renewedAccessToken) {
        headers.set('Authorization', `Bearer ${renewedAccessToken}`);
        response = await fetch(url, { ...init, headers });
      }
    }

    return response;
  };

  const handleAuth = async (event: FormEvent) => {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError('');
    try {
      const response = await fetch(
        `${BOOKING_API}/auth/${authMode === 'login' ? 'login' : 'register'}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            authMode === 'login'
              ? { email, password }
              : { name, email, password },
          ),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setAuthError(
          Array.isArray(result.message)
            ? result.message.join(', ')
            : result.message || 'Unable to continue.',
        );
        return;
      }
      saveAuth(result);
    } catch {
      setAuthError('Could not reach the booking service.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    if (accessToken) {
      void fetch(`${BOOKING_API}/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('authUser');
    setAccessToken('');
    setRefreshToken('');
    setAuthUser(null);
    setActiveCheckout(null);
  };

  const fetchSeats = async () => {
    try {
      const response = await fetch(`${INVENTORY_API}/seats/event/${EVENT_ID}`, {
        cache: 'no-store',
      });
      if (response.ok) {
        const nextSeats = (await response.json()) as Seat[];
        setSeats(
          [...nextSeats].sort((first, second) =>
            first.seatNumber.localeCompare(second.seatNumber, undefined, {
              numeric: true,
              sensitivity: 'base',
            }),
          ),
        );
      }
    } catch {
      // The live poll will retry on the next interval.
    }
  };

  const fetchMyBookings = async () => {
    if (!accessToken) return;
    try {
      const response = await authenticatedFetch(`${BOOKING_API}/bookings/my`, {
        cache: 'no-store',
      });
      if (response.ok) setMyBookings((await response.json()) as MyBooking[]);
    } catch {
      // Ignore transient polling errors.
    }
  };

  const fetchNotifications = async () => {
    if (!accessToken) return;
    try {
      const response = await authenticatedFetch(`${BOOKING_API}/notifications/my`, {
        cache: 'no-store',
      });
      if (response.ok) {
        setNotifications((await response.json()) as NotificationItem[]);
      }
    } catch {
      // Ignore transient polling errors.
    }
  };

  useEffect(() => {
    void fetchSeats();
    if (accessToken) {
      void fetchMyBookings();
      void fetchNotifications();
    }
    const interval = window.setInterval(() => void fetchSeats(), 120000);
    return () => window.clearInterval(interval);
  }, [accessToken]);

  useEffect(() => {
    if (!activeCheckout) return;
    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.floor(
          (new Date(activeCheckout.expiresAt).getTime() - Date.now()) / 1000,
        ),
      );
      setSecondsLeft(remaining);
      if (remaining === 0) {
        addLog(`Lock expired for seat ${activeCheckout.seat.seatNumber}.`);
        setActiveCheckout(null);
        void fetchSeats();
      }
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 500);
    const mockPayment = window.setTimeout(async () => {
      try {
        const response = await fetch(`${BOOKING_API}/payments/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentIntentId: activeCheckout.paymentIntentId,
            bookingId: activeCheckout.bookingId,
            event: 'payment.succeeded',
          }),
        });
        const result = await response.json();
        if (response.ok) {
          addLog(`Seat ${activeCheckout.seat.seatNumber} confirmed.`);
          addLog('Ticket sent to your email and notification inbox.');
          setActiveCheckout(null);
          await fetchMyBookings();
          await fetchNotifications();
          await fetchSeats();
        } else {
          addLog(`Payment rejected: ${result.message}`);
        }
      } catch {
        addLog('Payment service could not be reached.');
      }
    }, 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(mockPayment);
    };
  }, [activeCheckout]);

  const handleSelectSeat = async (seat: Seat) => {
    if (seat.status !== 'AVAILABLE' || !accessToken) return;
    try {
      const lockResponse = await authenticatedFetch(`${BOOKING_API}/bookings/lock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ seatId: seat.id }),
      });
      const lock = await lockResponse.json();
      if (!lockResponse.ok) {
        addLog(`Seat ${seat.seatNumber} is no longer available.`);
        await fetchSeats();
        return;
      }
      const intentResponse = await authenticatedFetch(
        `${BOOKING_API}/payments/create-intent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookingId: lock.bookingId,
            amount: Number(seat.price),
          }),
        },
      );
      const intent = await intentResponse.json();
      if (!intentResponse.ok) {
        addLog(`Could not create payment intent.`);
        await fetchSeats();
        return;
      }
      setActiveCheckout({
        seat,
        bookingId: lock.bookingId,
        paymentIntentId: intent.paymentIntentId,
        expiresAt: intent.expiresAt,
      });
      addLog(`Seat ${seat.seatNumber} reserved for checkout.`);
      await fetchSeats();
    } catch {
      addLog('Could not reserve this seat.');
    }
  };

  const handleSimulatePayment = async (
    event: 'payment.succeeded' | 'payment.failed',
  ) => {
    if (!activeCheckout) return;
    const response = await fetch(`${BOOKING_API}/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentIntentId: activeCheckout.paymentIntentId,
        bookingId: activeCheckout.bookingId,
        event,
      }),
    });
    const result = await response.json();
    if (response.ok && event === 'payment.succeeded') {
      addLog(`Seat ${activeCheckout.seat.seatNumber} confirmed.`);
      setActiveCheckout(null);
      await fetchMyBookings();
      await fetchNotifications();
    } else if (response.ok) {
      addLog(`Payment failed. Your seat is still held.`);
    } else {
      addLog(`Payment rejected: ${result.message}`);
    }
    await fetchSeats();
  };

  if (!authUser) {
    return (
      <main className="auth-shell">
        <section className="auth-showcase">
          <div className="brand">
            <span className="brand-mark">FT</span>
            <span>Flash Tickets</span>
          </div>
          <div className="showcase-copy">
            <span className="eyebrow">LIVE EVENT DEMO</span>
            <h1>Get closer to the moments that matter.</h1>
            <p>
              Reserve seats, complete a simulated checkout, and receive a
              digital ticket in seconds.
            </p>
          </div>
          <div className="showcase-event">
            <div className="event-glow" />
            <span>COLDPLAY · LIVE</span>
            <strong>Delhi 2026</strong>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-card">
            <span className="demo-badge">Demo account</span>
            <h2>{authMode === 'login' ? 'Welcome back' : 'Create account'}</h2>
            <p className="auth-subtitle">
              {authMode === 'login'
                ? 'Sign in to browse and reserve seats.'
                : 'Create a demo account to start booking.'}
            </p>
            <form onSubmit={handleAuth}>
              {authMode === 'register' && (
                <label>
                  Full name
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Satyam Kumar"
                    required
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                  minLength={8}
                />
              </label>
              {authError && <div className="auth-error">{authError}</div>}
              <button className="primary-button" disabled={authLoading}>
                {authLoading
                  ? 'Please wait…'
                  : authMode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
              </button>
            </form>
            <button
              className="text-button"
              onClick={() =>
                setAuthMode(authMode === 'login' ? 'register' : 'login')
              }
            >
              {authMode === 'login'
                ? 'New here? Create an account'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </section>
      </main>
    );
  }

  const availableCount = seats.filter(
    (seat) => seat.status === 'AVAILABLE',
  ).length;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand brand-dark">
          <span className="brand-mark">FT</span>
          <span>Flash Tickets</span>
        </div>
        <div className="account-menu">
          <div className="inbox-chip">Inbox {notifications.length}</div>
          <div className="avatar">{authUser.name.charAt(0).toUpperCase()}</div>
          <div className="account-copy">
            <strong>{authUser.name}</strong>
            <span>{authUser.email}</span>
          </div>
          <button className="logout-button" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      <div className="dashboard">
        <aside className="event-sidebar">
          <span className="eyebrow">UPCOMING EVENT</span>
          <h1>Coldplay Live</h1>
          <p>JLN Stadium · New Delhi</p>
          <div className="event-date">
            <strong>31</strong>
            <span>
              DEC
              <br />
              2026
            </span>
          </div>
          <div className="seat-summary">
            <span>Available now</span>
            <strong>{availableCount}</strong>
          </div>
        </aside>

        <section className="seat-area">
          <div className="seat-toolbar">
            <div>
              <span className="eyebrow">SELECT YOUR EXPERIENCE</span>
              <h2>Choose a seat</h2>
            </div>
            <div className="legend">
              <span>
                <i className="available" /> Available
              </span>
              <span>
                <i className="locked" /> Locked
              </span>
              <span>
                <i className="booked" /> Booked
              </span>
            </div>
          </div>

          <div className="stage">STAGE</div>
          <div className="seat-grid">
            {seats.map((seat) => (
              <button
                key={seat.id}
                className={`seat ${seat.status.toLowerCase()}`}
                disabled={seat.status !== 'AVAILABLE'}
                onClick={() => void handleSelectSeat(seat)}
                title={`${seat.seatNumber} · ₹${seat.price}`}
              >
                {seat.seatNumber}
              </button>
            ))}
          </div>
        </section>

        <aside className="details-panel">
          {activeCheckout ? (
            <div className="checkout-card">
              <span className="eyebrow">CHECKOUT</span>
              <h3>Seat {activeCheckout.seat.seatNumber}</h3>
              <div className="countdown">
                <span>Time left</span>
                <strong>
                  {Math.floor(secondsLeft / 60)}:
                  {String(secondsLeft % 60).padStart(2, '0')}
                </strong>
              </div>
              <div className="payment-summary">
                <span>Ticket</span>
                <strong>₹{activeCheckout.seat.price}</strong>
              </div>
              <button
                className="primary-button"
                onClick={() => void handleSimulatePayment('payment.succeeded')}
              >
                Complete demo payment
              </button>
              <button
                className="secondary-button"
                onClick={() => void handleSimulatePayment('payment.failed')}
              >
                Simulate failure
              </button>
            </div>
          ) : (
            <div className="empty-checkout">
              <span className="empty-icon">✦</span>
              <h3>Your checkout</h3>
              <p>Select an available seat to begin.</p>
            </div>
          )}

          {myBookings.length > 0 && (
            <div className="side-section">
              <h3>My tickets</h3>
              {myBookings.slice(0, 3).map((booking) => (
                <div className="ticket-row" key={booking.id}>
                  <span>{booking.seat?.seatNumber ?? 'Seat'}</span>
                  <div>
                    <strong>{booking.event?.name ?? 'Confirmed ticket'}</strong>
                    <small>₹{booking.amount}</small>
                  </div>
                </div>
              ))}
            </div>
          )}

          {notifications.length > 0 && (
            <div className="side-section">
              <h3>Notifications</h3>
              {notifications.slice(0, 3).map((notification) => (
                <div className="notification-row" key={notification.id}>
                  <span>{notification.channel === 'EMAIL' ? '✉' : 'SMS'}</span>
                  <div>
                    <strong>{notification.title}</strong>
                    {notification.previewUrl && (
                      <a
                        href={notification.previewUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Preview email
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {logs.length > 0 && (
        <div className="activity-strip">
          <span>ACTIVITY</span>
          <strong>{logs[0].replace(/^\[[^\]]+\]\s*/, '')}</strong>
        </div>
      )}
    </main>
  );
}
