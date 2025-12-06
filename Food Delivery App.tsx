/* ##Timelene of Devlopment
- Planning: 2 days
- Model training: 1 week
- UI development: 3 days
*/
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  getDocs,
  query,
  orderBy,
  limit,
} from "firebase/firestore";

const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "REPLACE",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "REPLACE",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "REPLACE",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "REPLACE",
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "REPLACE",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "REPLACE",
};

if (!getApps().length) initializeApp(firebaseConfig);
const auth = getAuth();
const db = getFirestore();
const provider = new GoogleAuthProvider();

type MenuItem = { id: string; name: string; price: number };
type Restaurant = {
  id: string;
  name: string;
  tags?: string[];
  rating?: number;
  eta?: string;
  cover?: string;
  menu?: MenuItem[];
};

export default function Page() {
  // dual-auth: session (NextAuth) or firebaseUser (Firebase client)
  const [session, setSession] = useState<any | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<any | null>(null);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [q, setQ] = useState("");
  const [activeTag, setActiveTag] = useState("All");
  const [cart, setCart] = useState<Record<string, any>>({});
  const [showCart, setShowCart] = useState(false);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    // check NextAuth session endpoint
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/session");
        if (!mounted) return;
        if (res.ok) {
          const json = await res.json();
          setSession(json || null);
        } else {
          setSession(null);
        }
      } catch (e) {
        setSession(null);
      }
    })();
    // firebase auth listener
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u || null);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const res = await fetch("/api/restaurants");
        const json = await res.json();
        if (!mounted) return;
        setRestaurants(json || []);
      } catch (e) {
        console.error("restaurants load failed", e);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const tags = useMemo(
    () => ["All", ...Array.from(new Set(restaurants.flatMap((r) => r.tags || []))).slice(0, 8)],
    [restaurants]
  );

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (activeTag !== "All" && !(r.tags || []).includes(activeTag)) return false;
      if (!qq) return true;
      if ((r.name || "").toLowerCase().includes(qq)) return true;
      if ((r.tags || []).join(" ").toLowerCase().includes(qq)) return true;
      if ((r.menu || []).some((m) => m.name.toLowerCase().includes(qq))) return true;
      return false;
    });
  }, [restaurants, q, activeTag]);

  function addToCart(item: MenuItem, rest: Restaurant) {
    setCart((c) => {
      const key = `${rest.id}-${item.id}`;
      const prev = c[key] || { ...item, restName: rest.name, qty: 0 };
      return { ...c, [key]: { ...prev, qty: prev.qty + 1 } };
    });
    setShowCart(true);
  }
  function changeQty(key: string, delta: number) {
    setCart((c) => {
      const it = c[key];
      if (!it) return c;
      const next = it.qty + delta;
      if (next <= 0) {
        const copy = { ...c };
        delete copy[key];
        return copy;
      }
      return { ...c, [key]: { ...it, qty: next } };
    });
  }
  function clearCart() {
    setCart({});
    setShowCart(false);
  }

  const cartItems = useMemo(() => Object.entries(cart).map(([k, v]) => ({ key: k, ...v })), [cart]);
  const subtotal = cartItems.reduce((s, it) => s + it.price * it.qty, 0);
  const delivery = subtotal > 0 ? 29 : 0;
  const total = subtotal + delivery;

  async function signInFirebase() {
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      console.error("firebase signin failed", e);
      alert("Firebase sign-in failed");
    }
  }
  function signOutFirebase() {
    signOut(auth).catch(console.error);
  }
  function signInNextAuth() {
    window.location.href = "/api/auth/signin";
  }
  function signOutNextAuth() {
    window.location.href = "/api/auth/signout";
  }

  async function checkout() {
    const userId = session?.user?.email || firebaseUser?.uid || null;
    if (!userId) {
      alert("Please sign in (NextAuth or Firebase) before checking out.");
      return;
    }
    if (cartItems.length === 0) {
      alert("Cart is empty");
      return;
    }
    setPlacing(true);
    try {
      // prefer server-side call
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          items: cartItems,
          subtotal,
          delivery,
          total,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        console.error("order error", json);
        alert("Order failed: " + (json?.error || res.statusText));
      } else {
        alert("Order placed: " + (json.id || "ok"));
        clearCart();
      }
    } catch (e) {
      console.error("checkout failed", e);
      alert("Checkout failed");
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 antialiased">
      <header className="bg-white sticky top-0 z-40">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-orange-400 to-pink-500 flex items-center justify-center text-white font-bold">FD</div>
            <div className="text-sm font-semibold">Foodly</div>
          </div>

          <div className="flex-1">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search restaurants, dishes or cuisines" className="w-full bg-slate-100 border border-transparent rounded-xl py-2 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
          </div>

          <div className="flex items-center gap-2">
            {/* show NextAuth session user if present else firebase user */}
            {session?.user ? (
              <div className="flex items-center gap-2">
                <img src={session.user.image} alt="avatar" className="w-8 h-8 rounded-full" />
                <button onClick={signOutNextAuth} className="text-sm px-3 py-1 rounded border">Sign out</button>
              </div>
            ) : firebaseUser ? (
              <div className="flex items-center gap-2">
                <img src={firebaseUser.photoURL} alt="avatar" className="w-8 h-8 rounded-full" />
                <button onClick={signOutFirebase} className="text-sm px-3 py-1 rounded border">Sign out</button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button onClick={signInNextAuth} className="text-sm px-3 py-1 rounded bg-indigo-600 text-white">Sign in (NextAuth)</button>
                <button onClick={signInFirebase} className="text-sm px-3 py-1 rounded border">Sign in (Firebase)</button>
              </div>
            )}

            <button onClick={() => setShowCart((s) => !s)} className="relative bg-white p-2 rounded-full shadow">
              <span className="sr-only">Open cart</span>🛒
              {cartItems.length > 0 && <span className="absolute -top-1 -right-1 text-xs bg-red-600 text-white rounded-full w-5 h-5 flex items-center justify-center">{cartItems.length}</span>}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        <h1 className="text-2xl font-extrabold">Delicious food, delivered fast</h1>
        <p className="text-sm text-slate-600 mt-1">High-performance single-file UI with NextAuth + Firebase fallback.</p>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
          {tags.map((t) => (
            <button key={t} onClick={() => setActiveTag(t)} className={`flex-shrink-0 px-3 py-1 rounded-full border ${activeTag === t ? "bg-indigo-600 text-white" : "bg-white"} text-sm`}>
              {t}
            </button>
          ))}
        </div>

        <section className="mt-4 grid grid-cols-1 gap-4">
          {loading && <div className="p-6 text-center text-slate-500">Loading restaurants…</div>}

          {!loading && filtered.length === 0 && <div className="text-center text-slate-500 py-12">No restaurants found.</div>}

          {!loading &&
            filtered.map((r) => (
              <article key={r.id} className="bg-white rounded-2xl shadow-sm overflow-hidden">
                <div className="md:flex">
                  <img src={r.cover} alt={r.name} className="w-full h-44 object-cover md:w-40 md:h-36" />
                  <div className="p-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-semibold">{r.name}</h3>
                        <div className="text-xs text-slate-500 mt-1">{(r.tags || []).join(" • ")}</div>
                      </div>
                      <div className="text-right text-xs text-slate-500">
                        <div className="bg-green-50 px-2 py-0.5 rounded text-green-800 inline-block">{r.rating} ⭐</div>
                        <div className="mt-2">{r.eta}</div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-2 text-sm">
                      {(r.menu || []).slice(0, 4).map((m) => (
                        <div key={m.id} className="flex justify-between items-center">
                          <div className="truncate">
                            <div className="font-medium">{m.name}</div>
                            <div className="text-xs text-slate-400">₹{m.price}</div>
                          </div>
                          <button onClick={() => addToCart(m, r)} className="ml-2 px-3 py-1 text-sm rounded bg-indigo-600 text-white">
                            Add
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            ))}
        </section>
      </main>

      {/* Cart Drawer */}
      <div className={`fixed right-4 bottom-4 w-80 md:w-96 transition-transform ${showCart ? "translate-y-0" : "translate-y-40"}`}>
        <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
          <div className="p-3 border-b flex justify-between items-center">
            <div className="font-semibold">Your cart</div>
            <div className="text-sm text-slate-500">{cartItems.length} items</div>
          </div>

          <div className="p-3 max-h-64 overflow-y-auto text-sm space-y-3">
            {cartItems.length === 0 && <div className="text-slate-500">Cart is empty</div>}
            {cartItems.map((it) => (
              <div key={it.key} className="flex justify-between items-center">
                <div>
                  <div className="font-medium">{it.name}</div>
                  <div className="text-xs text-slate-400">{it.restName}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => changeQty(it.key, -1)} className="px-2 border rounded">
                    -
                  </button>
                  <div className="w-6 text-center">{it.qty}</div>
                  <button onClick={() => changeQty(it.key, 1)} className="px-2 border rounded">
                    +
                  </button>
                </div>
                <div className="w-14 text-right">₹{it.price * it.qty}</div>
              </div>
            ))}
          </div>

          <div className="p-3 border-t">
            <div className="flex justify-between text-sm text-slate-600">
              <div>Subtotal</div>
              <div>₹{subtotal}</div>
            </div>
            <div className="flex justify-between text-sm text-slate-600">
              <div>Delivery</div>
              <div>₹{delivery}</div>
            </div>
            <div className="flex justify-between font-semibold text-lg mt-2">
              <div>Total</div>
              <div>₹{total}</div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={clearCart} className="px-3 py-2 rounded border">
                Clear
              </button>
              <button onClick={checkout} disabled={placing} className="px-3 py-2 rounded bg-green-600 text-white">
                {placing ? "Placing…" : "Checkout"}
              </button>
            </div>

            <div className="mt-2 text-xs text-slate-400">Orders are submitted to /api/orders (server-side). Ensure server routes and rules are configured.</div>
          </div>
        </div>
      </div>

      <footer className="mt-8 text-center text-xs text-slate-400 pb-8">Demo · NextAuth+Firebase fallback · Single-file frontend</footer>
    </div>
  );
}
