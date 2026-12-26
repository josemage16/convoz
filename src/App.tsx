import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  CreditCard,
  FileText,
  HeartHandshake,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  PhoneCall,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { clearAccessToken } from './services/googleAuth';
import type { OrderRecord, Product } from './types';
import { AcquisitionModal } from './components/AcquisitionModal';
import { MyOrdersDrawer } from './components/MyOrdersDrawer';

const WHATSAPP_URL =
  'https://wa.me/59894460486?text=' +
  encodeURIComponent(
    'Hola ConVoz, me gustaría recibir más información sobre sus servicios de contención telefónica.'
  );

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [selectedVariantByProduct, setSelectedVariantByProduct] = useState<Record<string, string>>(
    {}
  );

  const [user, setUser] = useState<User | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [authBanner, setAuthBanner] = useState<{ msg: string; fallbackUrl?: string } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modal & Drawer state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalProductId, setModalProductId] = useState('');
  const [modalVariantId, setModalVariantId] = useState('');
  const [resumeOrder, setResumeOrder] = useState<OrderRecord | null>(null);
  const [paymentReturnFlag, setPaymentReturnFlag] = useState<{
    status: string;
    paymentId?: string;
  } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Load 3 ConVoz products from Firestore (public catalog collection)
  useEffect(() => {
    const q = query(collection(db, 'products'), orderBy('orderIndex', 'asc'));
    const unsub = onSnapshot(
      q,
      async (snap) => {
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }));
          setProducts(list);
          setProductsLoading(false);
          return;
        }
        // Trigger server seed if database was freshly created
        try {
          const res = await fetch('/api/products');
          if (res.ok) {
            const data = (await res.json()) as { products: Product[] };
            setProducts(data.products || []);
          }
        } catch {
          // Wait for snapshot retry
        } finally {
          setProductsLoading(false);
        }
      },
      (err) => {
        setProductsLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );
    return () => unsub();
  }, []);

  // Auth listener + strictly scoped per-user orders listener
  useEffect(() => {
    let unsubOrders: Unsubscribe | null = null;
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      unsubOrders?.();
      unsubOrders = null;

      if (!currentUser) {
        clearAccessToken();
        setOrders([]);
        return;
      }

      const ordersQ = query(
        collection(db, 'orders'),
        where('ownerId', '==', currentUser.uid)
      );
      unsubOrders = onSnapshot(
        ordersQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setOrders(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
      );
    });

    return () => {
      unsubOrders?.();
      unsubAuth();
    };
  }, []);

  // Detect return from dLocal Go payment link (?orderId=...&payment=success)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const returnedOrderId = params.get('orderId') || params.get('order_id');
    const paymentStatus = (params.get('payment') || params.get('status') || '').toLowerCase();
    const paymentId = params.get('payment_id') || params.get('transaction_id') || undefined;

    if (!returnedOrderId || !user) return;

    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'orders', returnedOrderId));
        if (snap.exists() && snap.data().ownerId === user.uid) {
          const order = { id: snap.id, ...(snap.data() as Omit<OrderRecord, 'id'>) };
          setResumeOrder(order);
          setPaymentReturnFlag(paymentStatus ? { status: paymentStatus, paymentId } : null);
          setModalOpen(true);
          window.history.replaceState({}, '', window.location.pathname);
        }
      } catch (err) {
        console.warn('Unable to resume returned order:', err);
      }
    })();
  }, [user]);

  function openProductAcquisition(product: Product) {
    const chosenVariant =
      selectedVariantByProduct[product.id] || product.variants?.[0]?.id || '';
    setResumeOrder(null);
    setPaymentReturnFlag(null);
    setModalProductId(product.id);
    setModalVariantId(chosenVariant);
    setModalOpen(true);
  }

  async function handleHeaderSignIn() {
    setAuthBanner(null);
    const res = await signInWithGoogle();
    if (!res.user && res.errorMessage) {
      setAuthBanner({ msg: res.errorMessage, fallbackUrl: res.standaloneFallbackUrl });
    }
  }

  return (
    <div className="min-h-screen bg-white text-[#102A2E]">
      {/* ====================================================================
          HEADER
          ==================================================================== */}
      <header className="sticky top-0 z-40 border-b border-[#184C52]/10 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <a href="#inicio" className="flex items-center gap-3" aria-label="ConVoz — Inicio">
            <img
              src="/assets/logo-convoz.png"
              alt="ConVoz — Espacio de Charla"
              className="h-12 w-auto object-contain sm:h-14"
            />
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#395559] md:flex">
            <a href="#informacion" className="transition hover:text-[#184C52]">
              Qué es ConVoz
            </a>
            <a href="#productos" className="transition hover:text-[#184C52]">
              Productos
            </a>
            <a href="#como-funciona" className="transition hover:text-[#184C52]">
              Cómo funciona
            </a>
            <a href="#confidencialidad" className="transition hover:text-[#184C52]">
              Confidencialidad
            </a>
            <a href="#contacto" className="transition hover:text-[#184C52]">
              Contacto
            </a>
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#184C52]/20 bg-[#EFF5F5] px-3.5 py-2 text-sm font-semibold text-[#184C52] transition hover:bg-[#DFECEC]"
                >
                  <UserCheck className="h-4 w-4" />
                  Mis citas ({orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  title="Cerrar sesión"
                  className="rounded-xl p-2 text-[#5C7579] transition hover:bg-[#EFF5F5] hover:text-[#102A2E]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleHeaderSignIn()}
                className="rounded-xl border border-[#184C52]/20 px-3.5 py-2 text-sm font-semibold text-[#184C52] transition hover:bg-[#EFF5F5]"
              >
                Ingresar con Google
              </button>
            )}
            <a
              href="#productos"
              className="rounded-xl bg-[#184C52] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#0F3135]"
            >
              Adquirir servicio
            </a>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-xl p-2 text-[#184C52] md:hidden"
            aria-label="Abrir menú"
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/* Mobile Nav */}
        {mobileMenuOpen && (
          <div className="border-t border-[#184C52]/10 bg-white px-5 py-4 md:hidden">
            <div className="flex flex-col gap-3 text-sm font-medium text-[#395559]">
              <a href="#informacion" onClick={() => setMobileMenuOpen(false)}>
                Qué es ConVoz
              </a>
              <a href="#productos" onClick={() => setMobileMenuOpen(false)}>
                Productos
              </a>
              <a href="#como-funciona" onClick={() => setMobileMenuOpen(false)}>
                Cómo funciona
              </a>
              <a href="#confidencialidad" onClick={() => setMobileMenuOpen(false)}>
                Confidencialidad
              </a>
              <a href="#contacto" onClick={() => setMobileMenuOpen(false)}>
                Contacto
              </a>
              <div className="mt-2 flex flex-col gap-2 border-t border-[#184C52]/10 pt-3">
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setDrawerOpen(true);
                    }}
                    className="rounded-xl bg-[#EFF5F5] px-4 py-2.5 text-center font-semibold text-[#184C52]"
                  >
                    Mis contrataciones ({orders.length})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleHeaderSignIn();
                    }}
                    className="rounded-xl border border-[#184C52]/25 px-4 py-2.5 text-center font-semibold text-[#184C52]"
                  >
                    Ingresar con Google
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {authBanner && (
        <div
          role="alert"
          className="mx-auto mt-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          <span>{authBanner.msg}</span>
          {authBanner.fallbackUrl && (
            <a
              href={authBanner.fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Abrir en navegador para iniciar sesión
            </a>
          )}
        </div>
      )}

      <main id="inicio">
        {/* ==================================================================
            1) SECCIÓN DE INFORMACIÓN GENERAL — HERO + PROPÓSITO + PILARES
            ================================================================== */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#EFF5F5] via-[#FAF8F4] to-white py-14 sm:py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.12fr_0.88fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#184C52]/15 bg-white px-3.5 py-1.5 text-xs font-bold uppercase tracking-widest text-[#184C52]">
                <Sparkles className="h-3.5 w-3.5 text-[#9F7A44]" />
                Contención telefónica para adultos mayores
              </span>
              <h1 className="mt-5 font-serif text-4xl font-semibold leading-tight tracking-tight text-[#102A2E] sm:text-5xl">
                Presencia, escucha genuina y resguardo en cada llamada.
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-[#395559]">
                <strong>ConVoz</strong> es un servicio de contención telefónica pensado para
                contener, apoyar, acompañar y hacer más llevadero el día a día de nuestros seres
                queridos de mayor edad, con calidez humana, seriedad profesional y absoluta
                confidencialidad.
              </p>

              <div className="mt-8 flex flex-wrap gap-3.5">
                <a
                  href="#productos"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#184C52] px-6 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#0F3135]"
                >
                  Ver los 3 productos
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#184C52]/25 bg-white px-6 py-3.5 text-base font-semibold text-[#184C52] transition hover:bg-[#EFF5F5]"
                >
                  <MessageCircle className="h-4 w-4 text-[#1E7E4F]" />
                  Consultar por WhatsApp
                </a>
              </div>

              <div className="mt-9 grid gap-3 sm:grid-cols-3">
                <div className="flex items-center gap-2.5 rounded-xl border border-[#184C52]/10 bg-white/80 px-3.5 py-2.5 text-xs font-medium text-[#395559]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#184C52]" />
                  <span>Estándares HIPAA</span>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#184C52]/10 bg-white/80 px-3.5 py-2.5 text-xs font-medium text-[#395559]">
                  <HeartHandshake className="h-4 w-4 shrink-0 text-[#184C52]" />
                  <span>Guía en salud mental y wellness</span>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl border border-[#184C52]/10 bg-white/80 px-3.5 py-2.5 text-xs font-medium text-[#395559]">
                  <Lock className="h-4 w-4 shrink-0 text-[#184C52]" />
                  <span>100% confidencial</span>
                </div>
              </div>
            </div>

            <div className="relative">
              <div className="overflow-hidden rounded-3xl border border-[#184C52]/15 bg-white shadow-xl">
                <img
                  src="/assets/hero-convoz.jpg"
                  alt="Adulta mayor sonriendo serenamente durante una llamada telefónica cálida"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="flex items-center gap-4 bg-[#0F3135] px-6 py-5 text-white">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <PhoneCall className="h-5 w-5 text-[#D9E7E8]" />
                  </div>
                  <div>
                    <p className="font-serif text-base font-semibold">
                      Un espacio de charla cuidado y cercano
                    </p>
                    <p className="text-xs text-[#D9E7E8]">
                      Solo hace falta atender el teléfono. Sin aplicaciones complejas.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Información General: Propósito, Enfoque y Pilares */}
        <section id="informacion" className="py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid items-start gap-8 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-[#619092]">
                  Información general
                </span>
                <h2 className="mt-2 font-serif text-3xl font-semibold text-[#102A2E] sm:text-4xl">
                  Acompañamiento humano con solidez, respeto y calidez
                </h2>
                <p className="mt-4 text-base leading-relaxed text-[#395559]">
                  En <strong>ConVoz</strong> diseñamos tres modalidades claras de acompañamiento
                  telefónico creadas específicamente para contener, apoyar y hacer más llevadero el
                  tiempo de nuestros seres queridos de mayor edad. Cada conversación es un espacio
                  sereno de escucha activa donde pueden expresarse libremente y sentirse valorados.
                </p>
              </div>

              <aside className="rounded-2xl border border-[#9F7A44]/30 bg-[#FAF8F4] p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-[#9F7A44]">
                  Enfoque claro y responsable
                </p>
                <p className="mt-2.5 text-sm leading-relaxed text-[#395559]">
                  <strong>No somos un servicio psicológico ni clínico</strong>, sino un servicio de{' '}
                  <strong>contención holística y soporte emocional</strong>. Contamos con
                  profesionales guiados por especialistas en salud mental y <em>wellness</em> que
                  brindan empatía, compañía y resguardo en cada llamada.
                </p>
              </aside>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {[
                {
                  icon: HeartHandshake,
                  title: 'Empatía y soporte emocional',
                  text: 'Profesionales capacitados y guiados por especialistas en salud mental y bienestar para brindar compañía genuina y escucha atenta.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Confidencialidad absoluta',
                  text: 'Cada charla es estrictamente privada entre el profesional y el titular, resguardando la información personal bajo altos estándares de seguridad.',
                },
                {
                  icon: Clock,
                  title: 'A su ritmo y sin barreras',
                  text: 'Elegís la modalidad, el día y el horario disponible en nuestra agenda. El adulto mayor solo necesita atender el teléfono.',
                },
              ].map((pillar) => (
                <article
                  key={pillar.title}
                  className="rounded-2xl border border-[#184C52]/12 bg-white p-6 shadow-xs transition hover:border-[#184C52]/30"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EFF5F5] text-[#184C52]">
                    <pillar.icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-serif text-xl font-semibold text-[#102A2E]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#395559]">{pillar.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ==================================================================
            2) SECCIÓN DE PRODUCTOS (3 PRODUCTOS CON BOTÓN PARA ADQUIRIR)
            ================================================================== */}
        <section id="productos" className="bg-[#EFF5F5] py-16 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-[#619092]">
                Nuestros Productos
              </span>
              <h2 className="mt-2 font-serif text-3xl font-semibold text-[#102A2E] sm:text-4xl">
                Tres formas de cuidar y acompañar
              </h2>
              <p className="mt-3 text-base text-[#395559]">
                Elegí el servicio que mejor se adapte a tu ser querido. En cada producto podés
                completar tus datos, abonar de forma segura con dLocal Go y reservar tu horario en
                Google Calendar.
              </p>
            </div>

            {productsLoading ? (
              <div className="mt-12 grid gap-7 lg:grid-cols-3">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-[460px] animate-pulse rounded-3xl border border-[#184C52]/10 bg-white/70 p-7"
                  />
                ))}
              </div>
            ) : (
              <div className="mt-12 grid gap-7 lg:grid-cols-3">
                {products.map((product, idx) => {
                  const chosenVariantId =
                    selectedVariantByProduct[product.id] || product.variants?.[0]?.id || '';
                  const chosenVariant =
                    product.variants.find((v) => v.id === chosenVariantId) || product.variants[0];
                  const isFeatured = idx === 0;

                  return (
                    <article
                      key={product.id}
                      className={`flex flex-col justify-between rounded-3xl border bg-white p-7 shadow-sm transition hover:shadow-md ${
                        isFeatured
                          ? 'border-[#184C52] ring-2 ring-[#184C52]/15'
                          : 'border-[#184C52]/15'
                      }`}
                    >
                      <div>
                        <span
                          className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                            isFeatured
                              ? 'bg-[#184C52] text-white'
                              : 'bg-[#EFF5F5] text-[#184C52]'
                          }`}
                        >
                          {product.badge}
                        </span>

                        <h3 className="mt-4 font-serif text-2xl font-semibold text-[#102A2E]">
                          {product.name}
                        </h3>
                        <p className="mt-1.5 text-sm font-medium text-[#619092]">
                          {product.tagline}
                        </p>
                        <p className="mt-4 text-sm leading-relaxed text-[#395559]">
                          {product.description}
                        </p>

                        {/* Package Variant Selector (for Llamadas Agendadas 3 / 6 / 9) */}
                        {product.variants.length > 1 && (
                          <div className="mt-5">
                            <p className="text-xs font-bold uppercase tracking-wide text-[#5C7579]">
                              Elegí tu paquete
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-2">
                              {product.variants.map((v) => {
                                const active = chosenVariant?.id === v.id;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() =>
                                      setSelectedVariantByProduct((prev) => ({
                                        ...prev,
                                        [product.id]: v.id,
                                      }))
                                    }
                                    className={`rounded-xl border px-2 py-2 text-center transition ${
                                      active
                                        ? 'border-[#184C52] bg-[#184C52] text-white'
                                        : 'border-[#184C52]/20 bg-[#FAF8F4] text-[#102A2E] hover:border-[#184C52]'
                                    }`}
                                  >
                                    <span className="block text-xs font-bold">{v.shortLabel}</span>
                                    <span
                                      className={`mt-0.5 block text-[11px] ${
                                        active ? 'text-[#D9E7E8]' : 'text-[#5C7579]'
                                      }`}
                                    >
                                      {v.priceDisplay}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Price display */}
                        <div className="mt-5 rounded-2xl bg-[#FAF8F4] px-4 py-3.5">
                          <span className="block text-xs text-[#5C7579]">
                            {chosenVariant?.label || product.name}
                          </span>
                          <span className="font-serif text-3xl font-bold text-[#184C52]">
                            {chosenVariant?.priceDisplay || product.priceDisplay}
                          </span>
                        </div>

                        {/* Highlights */}
                        <ul className="mt-5 space-y-2.5 text-sm text-[#395559]">
                          {product.highlights.map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#184C52]" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={() => openProductAcquisition(product)}
                        className={`mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold transition ${
                          isFeatured
                            ? 'bg-[#184C52] text-white shadow-sm hover:bg-[#0F3135]'
                            : 'border-2 border-[#184C52] bg-white text-[#184C52] hover:bg-[#184C52] hover:text-white'
                        }`}
                      >
                        {product.ctaLabel}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ==================================================================
            CÓMO FUNCIONA (4 PASOS DEL FLUJO COMPLETO)
            ================================================================== */}
        <section id="como-funciona" className="bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-[#619092]">
                Proceso simple y guiado
              </span>
              <h2 className="mt-2 font-serif text-3xl font-semibold text-[#102A2E] sm:text-4xl">
                Cómo adquirir y agendar tu servicio
              </h2>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  num: '01',
                  icon: UserCheck,
                  title: 'Completás tus datos',
                  desc: 'Elegís tu producto y registrás nombre, apellido, celular internacional, email, fecha de nacimiento y país.',
                },
                {
                  num: '02',
                  icon: CreditCard,
                  title: 'Abonás con dLocal Go',
                  desc: 'Accedés al enlace seguro de pago de dLocal Go y validamos tu operación de forma inmediata.',
                },
                {
                  num: '03',
                  icon: Calendar,
                  title: 'Agendás en Calendar',
                  desc: 'Con el pago validado, elegís el día y horario libre en los slots disponibles de Google Calendar.',
                },
                {
                  num: '04',
                  icon: Mail,
                  title: 'Recibís email + PDF',
                  desc: 'Te enviamos un correo con la confirmación de tu agenda y el archivo PDF con Términos y Condiciones.',
                },
              ].map((item) => (
                <div
                  key={item.num}
                  className="rounded-2xl border border-[#184C52]/12 bg-[#FAF8F4] p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-serif text-2xl font-bold text-[#619092]">{item.num}</span>
                    <item.icon className="h-5 w-5 text-[#184C52]" />
                  </div>
                  <h3 className="mt-4 font-serif text-lg font-semibold text-[#102A2E]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#395559]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================================================================
            CONFIDENCIALIDAD Y RESGUARDO
            ================================================================== */}
        <section id="confidencialidad" className="bg-[#0F3135] py-16 text-white sm:py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#A5C4C6]">
                Privacidad y resguardo
              </span>
              <h2 className="mt-2 font-serif text-3xl font-semibold sm:text-4xl">
                Confidencialidad absoluta en cada encuentro
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#D9E7E8]">
                Sabemos que abrir un espacio de diálogo personal exige máxima confianza. Protegemos
                cada dato personal y cada conversación con estándares estrictos de resguardo e
                intimidad.
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                {[
                  'Estándares HIPAA',
                  'Confidencialidad Total',
                  'Soporte Holístico',
                  'Términos y Condiciones claros',
                ].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-[#EFF5F5]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-white/15 bg-white/5 p-7">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[#D9E7E8]">
                <FileText className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-serif text-xl font-semibold">
                Términos y Condiciones transparentes
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#D9E7E8]">
                Podés consultar nuestro documento oficial en PDF en cualquier momento. Al confirmar
                tu cita también lo recibirás adjunto en tu correo electrónico.
              </p>
              <a
                href="/api/terms-pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F3135] transition hover:bg-[#EFF5F5]"
              >
                <FileText className="h-4 w-4" />
                Ver Términos y Condiciones (PDF)
              </a>
            </div>
          </div>
        </section>

        {/* ==================================================================
            CONTACTO
            ================================================================== */}
        <section id="contacto" className="bg-[#FAF8F4] py-16">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-[#184C52]/15 bg-white p-8 shadow-xs sm:flex-row sm:items-center sm:p-10">
              <div className="max-w-xl">
                <span className="text-xs font-bold uppercase tracking-widest text-[#619092]">
                  Estamos para escucharte
                </span>
                <h2 className="mt-2 font-serif text-2xl font-semibold text-[#102A2E] sm:text-3xl">
                  ¿Tenés dudas antes de contratar?
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#395559]">
                  Escribinos directamente por WhatsApp para recibir asesoramiento cordial y
                  personalizado para familias y adultos mayores.
                </p>
              </div>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-2.5 rounded-xl bg-[#1E7E4F] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176740]"
              >
                <MessageCircle className="h-5 w-5" />
                WhatsApp +598 94 460 486
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* ====================================================================
          FOOTER
          ==================================================================== */}
      <footer className="border-t border-[#184C52]/10 bg-white py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-4">
            <img
              src="/assets/logo-convoz.png"
              alt="ConVoz"
              className="h-10 w-auto object-contain"
            />
            <p className="max-w-md text-xs leading-relaxed text-[#5C7579]">
              © {new Date().getFullYear()} ConVoz — Espacio de Charla. Contención holística y
              soporte emocional; no constituye terapia psicológica ni atención médica de urgencia.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs font-semibold text-[#184C52]">
            <a href="#informacion" className="hover:underline">
              Información general
            </a>
            <a href="#productos" className="hover:underline">
              Productos
            </a>
            <a href="/api/terms-pdf" target="_blank" rel="noopener noreferrer" className="hover:underline">
              Términos y Condiciones (PDF)
            </a>
          </div>
        </div>
      </footer>

      {/* 4-Step Acquisition Modal */}
      <AcquisitionModal
        isOpen={modalOpen}
        products={products}
        initialProductId={modalProductId}
        initialVariantId={modalVariantId}
        resumeOrder={resumeOrder}
        paymentReturnFlag={paymentReturnFlag}
        currentUser={user}
        onClose={() => {
          setModalOpen(false);
          setResumeOrder(null);
          setPaymentReturnFlag(null);
        }}
      />

      {/* Authenticated User Orders Drawer */}
      <MyOrdersDrawer
        isOpen={drawerOpen}
        orders={orders}
        onClose={() => setDrawerOpen(false)}
        onResumeOrder={(order) => {
          setResumeOrder(order);
          setPaymentReturnFlag(null);
          setModalOpen(true);
        }}
      />
    </div>
  );
}
