import { useEffect, useState } from 'react';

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
  const [seats, setSeats] = useState<Seat[]>([]);
  const [accessToken, setAccessToken] = useState(
    () => localStorage.getItem('accessToken') ?? '',
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('authUser');
    return saved ? (JSON.parse(saved) as AuthUser) : null;
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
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

  const saveAuth = (result: { accessToken: string; user: AuthUser }) => {
    localStorage.setItem('accessToken', result.accessToken);
    localStorage.setItem('authUser', JSON.stringify(result.user));
    setAccessToken(result.accessToken);
    setAuthUser(result.user);
    addLog(`Signed in as ${result.user.email}`);
  };

  const handleRegister = async () => {
    try {
      const response = await fetch(`${BOOKING_API}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const result = await response.json();
      if (!response.ok) {
        addLog(`Registration failed: ${result.message}`);
        return;
      }
      saveAuth(result);
    } catch (error) {
      addLog(
        `Registration error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const handleLogin = async () => {
    try {
      const response = await fetch(`${BOOKING_API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (!response.ok) {
        addLog(`Login failed: ${result.message}`);
        return;
      }
      saveAuth(result);
    } catch (error) {
      addLog(
        `Login error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('authUser');
    setAccessToken('');
    setAuthUser(null);
  };

  const fetchSeats = async () => {
    try {
      const response = await fetch(`${INVENTORY_API}/seats/event/${EVENT_ID}`, {
        cache: 'no-store',
      });
      if (response.ok) {
        setSeats((await response.json()) as Seat[]);
      }
    } catch {
      // Ignore transient polling errors.
    }
  };

  const fetchMyBookings = async () => {
    if (!accessToken) {
      setMyBookings([]);
      return;
    }

    try {
      const response = await fetch(`${BOOKING_API}/bookings/my`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (response.ok) {
        setMyBookings((await response.json()) as MyBooking[]);
      }
    } catch {
      // Ignore transient polling errors.
    }
  };

  const fetchNotifications = async () => {
    if (!accessToken) {
      setNotifications([]);
      return;
    }

    try {
      const response = await fetch(`${BOOKING_API}/notifications/my`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${accessToken}` },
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
    void fetchMyBookings();
    void fetchNotifications();
    const interval = window.setInterval(() => void fetchSeats(), 120000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    void fetchMyBookings();
    void fetchNotifications();
  }, [accessToken]);

  useEffect(() => {
    if (!activeCheckout) {
      return;
    }

    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.floor(
          (new Date(activeCheckout.expiresAt).getTime() - Date.now()) / 1000,
        ),
      );
      setSecondsLeft(remaining);
      if (remaining === 0) {
        addLog(`Lock expired for seat ${activeCheckout.seat.seatNumber}!`);
        setActiveCheckout(null);
        void fetchSeats();
      }
    };

    updateTimer();
    const timer = window.setInterval(updateTimer, 500);
    const mockPaymentTimer = window.setTimeout(async () => {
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
          addLog(
            `Mock payment completed for Seat ${activeCheckout.seat.seatNumber}.`,
          );
          addLog(
            `Ticket confirmed - email/SMS notification queued for ${authUser?.email ?? 'your account'}.`,
          );
          setActiveCheckout(null);
          await fetchMyBookings();
          await fetchNotifications();
          await fetchSeats();
        } else {
          addLog(`Mock webhook rejected: ${result.message}`);
        }
      } catch (error) {
        addLog(
          `Mock payment error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }, 3000);

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(mockPaymentTimer);
    };
  }, [activeCheckout]);

  const handleSelectSeat = async (seat: Seat) => {
    if (seat.status !== 'AVAILABLE') {
      return;
    }
    if (!accessToken) {
      addLog('Sign in before locking a seat.');
      return;
    }

    try {
      const lockResponse = await fetch(`${BOOKING_API}/bookings/lock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ seatId: seat.id }),
      });
      const lock = await lockResponse.json();

      if (!lockResponse.ok) {
        addLog(`Contention! Seat ${seat.seatNumber} failed: ${lock.message}`);
        await fetchSeats();
        return;
      }

      const intentResponse = await fetch(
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
        addLog(`Payment intent failed: ${intent.message}`);
        await fetchSeats();
        return;
      }

      setActiveCheckout({
        seat,
        bookingId: lock.bookingId,
        paymentIntentId: intent.paymentIntentId,
        expiresAt: intent.expiresAt,
      });
      addLog(
        `Locked Seat ${seat.seatNumber} (Intent: ${intent.paymentIntentId})`,
      );
      await fetchSeats();
    } catch (error) {
      addLog(
        `Error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const handleSimulatePayment = async (
    event: 'payment.succeeded' | 'payment.failed',
  ) => {
    if (!activeCheckout) {
      return;
    }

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
      addLog(
        `Paid & Confirmed Seat ${activeCheckout.seat.seatNumber}! Outbox event queued.`,
      );
      setActiveCheckout(null);
      await fetchMyBookings();
    } else if (response.ok) {
      addLog(
        `Payment failed for Seat ${activeCheckout.seat.seatNumber} - lock remains held.`,
      );
    } else {
      addLog(`Webhook rejected: ${result.message}`);
    }
    await fetchSeats();
  };

  return (
    <div
      style={{
        fontFamily: 'sans-serif',
        maxWidth: 820,
        margin: '2rem auto',
        padding: '0 1rem',
      }}
    >
      <h2>Flash Ticket Engine - Live Seat Map</h2>
      {authUser ? (
        <div
          style={{
            color: '#555',
            fontSize: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>
            Signed in as <strong>{authUser.email}</strong>
          </span>
          <span>
            Inbox <strong>{notifications.length}</strong>{' '}
            <button onClick={handleLogout}>Logout</button>
          </span>
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 12,
          }}
        >
          <input
            placeholder="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <input
            placeholder="Email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <input
            placeholder="Password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button onClick={() => void handleRegister()}>Register</button>
          <button onClick={() => void handleLogin()}>Login</button>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 12,
          marginTop: 20,
        }}
      >
        {seats.map((seat) => {
          const available = seat.status === 'AVAILABLE';
          const locked = seat.status === 'LOCKED';
          const background = available
            ? '#dcfce7'
            : locked
              ? '#fef3c7'
              : '#fee2e2';
          const border = available ? '#16a34a' : locked ? '#d97706' : '#dc2626';

          return (
            <button
              key={seat.id}
              disabled={!available}
              onClick={() => void handleSelectSeat(seat)}
              style={{
                padding: '16px 8px',
                borderRadius: 8,
                border: `2px solid ${border}`,
                backgroundColor: background,
                cursor: available ? 'pointer' : 'not-allowed',
                fontWeight: 600,
              }}
            >
              <div>Seat {seat.seatNumber}</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>{seat.status}</div>
            </button>
          );
        })}
      </div>

      {activeCheckout && (
        <div
          style={{
            marginTop: 24,
            padding: 16,
            border: '2px solid #2563eb',
            borderRadius: 8,
            background: '#eff6ff',
          }}
        >
          <h3>Checkout: Seat {activeCheckout.seat.seatNumber}</h3>
          <p>
            Time remaining: <strong>{secondsLeft}s</strong> | Intent:{' '}
            <code>{activeCheckout.paymentIntentId}</code>
          </p>
          <div style={{ display: 'flex', gap: 12 }}>
            <button
              onClick={() => void handleSimulatePayment('payment.succeeded')}
            >
              Pay Now
            </button>
            <button
              onClick={() => void handleSimulatePayment('payment.failed')}
            >
              Fail Payment
            </button>
            <button onClick={() => setActiveCheckout(null)}>Abandon Tab</button>
          </div>
        </div>
      )}

      {authUser && notifications.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <h3>Notification Inbox</h3>
          {notifications.map((notification) => (
            <div
              key={notification.id}
              style={{
                border: '1px solid #6b7280',
                borderRadius: 8,
                padding: 12,
                marginBottom: 8,
                background: '#f9fafb',
              }}
            >
              <strong>
                {notification.channel}: {notification.title}
              </strong>
              <div>{notification.message}</div>
              {notification.previewUrl && (
                <a
                  href={notification.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Preview test email
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {authUser && myBookings.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <h3>My Confirmed Tickets</h3>
          {myBookings.map((booking) => (
            <div
              key={booking.id}
              style={{
                border: '1px solid #16a34a',
                borderRadius: 8,
                padding: 12,
                marginBottom: 8,
                background: '#f0fdf4',
              }}
            >
              Booking <code>{booking.id}</code> | Seat{' '}
              <strong>{booking.seat?.seatNumber ?? '-'}</strong> |{' '}
              {booking.event?.name ?? 'Event'} | ₹{booking.amount}
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          marginTop: 24,
          background: '#111827',
          color: '#10b981',
          padding: 14,
          borderRadius: 8,
          fontSize: 13,
        }}
      >
        <strong>Live System Activity Log</strong>
        {logs.map((log, index) => (
          <div key={`${log}-${index}`} style={{ marginTop: 4 }}>
            {log}
          </div>
        ))}
      </div>
    </div>
  );
}
