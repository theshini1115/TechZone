(() => {
  // converter/runtime.js
  var Fragment = /* @__PURE__ */ Symbol("fragment");
  function element(type, props, ...children) {
    return { type, props: { ...props, children: (children.length ? children : [props?.children]).flat(Infinity).filter((x) => x !== null && x !== void 0 && typeof x !== "boolean") } };
  }
  var current;
  var cursor;
  var root;
  var rootView;
  var pending = false;
  var effects = [];
  var visited;
  var instances = /* @__PURE__ */ new Map();
  var same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  function slot(init) {
    const n = cursor++;
    if (!current.slots[n]) current.slots[n] = init();
    return current.slots[n];
  }
  function useState(initial) {
    const s = slot(() => ({ value: typeof initial === "function" ? initial() : initial }));
    if (!s.set) s.set = (value) => {
      const next = typeof value === "function" ? value(s.value) : value;
      if (!Object.is(next, s.value)) {
        s.value = next;
        schedule();
      }
    };
    return [s.value, s.set];
  }
  function useRef(value) {
    return slot(() => ({ current: value }));
  }
  function useMemo(fn, deps) {
    const s = slot(() => ({}));
    if (!same(s.deps, deps)) {
      s.value = fn();
      s.deps = deps;
    }
    return s.value;
  }
  function useCallback(fn, deps) {
    return useMemo(() => fn, deps);
  }
  function useId() {
    return slot(() => ({ value: "ui-" + Math.random().toString(36).slice(2) })).value;
  }
  function useEffect(fn, deps) {
    const s = slot(() => ({}));
    if (!same(s.deps, deps)) {
      s.deps = deps;
      effects.push(() => {
        s.cleanup?.();
        s.cleanup = fn();
      });
    }
  }
  function createContext(value) {
    const c = { value };
    c.Provider = { context: c };
    return c;
  }
  function useContext(c) {
    return c.value;
  }
  function expand(view, path = "0") {
    if (view === null || view === void 0 || typeof view === "boolean") return [];
    if (Array.isArray(view)) return view.flatMap((v, i) => expand(v, path + "." + (v?.props?.key ?? i)));
    if (typeof view !== "object") return [{ type: "#text", value: String(view), key: path }];
    const { type, props } = view;
    if (type === Fragment) return expand(props.children, path);
    if (type?.context) {
      const c = type.context, old = c.value;
      c.value = props.value;
      const result = expand(props.children, path);
      c.value = old;
      return result;
    }
    if (typeof type === "function") {
      const key = path + ":" + type.name;
      visited.add(key);
      let state = instances.get(key);
      if (!state) {
        state = { slots: [] };
        instances.set(key, state);
      }
      const previous = current, priorCursor = cursor;
      current = state;
      cursor = 0;
      let output;
      try {
        output = type(props);
      } finally {
        current = previous;
        cursor = priorCursor;
      }
      return expand(output, key);
    }
    return [{ type, props, key: props.key ?? path, children: expand(props.children, path) }];
  }
  var ignored = /* @__PURE__ */ new Set(["children", "key", "ref", "initial", "animate", "exit", "transition", "layout", "whileHover", "whileTap"]);
  var attributes = { className: "class", htmlFor: "for", tabIndex: "tabindex", autoComplete: "autocomplete", readOnly: "readonly", noValidate: "novalidate", maxLength: "maxlength", minLength: "minlength", strokeWidth: "stroke-width", strokeLinecap: "stroke-linecap", strokeLinejoin: "stroke-linejoin", fillRule: "fill-rule", clipRule: "clip-rule" };
  function propsToDOM(el, props, old = {}) {
    for (const name of /* @__PURE__ */ new Set([...Object.keys(old), ...Object.keys(props)])) {
      if (ignored.has(name) || name === "value" || name === "checked") continue;
      const value = props[name];
      if (/^on[A-Z]/.test(name)) {
        let event = name.slice(2).toLowerCase();
        if (event === "change" && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !["checkbox", "radio", "file"].includes(el.type)) event = "input";
        el._handlers ?? (el._handlers = {});
        if (el._handlers[name]) el.removeEventListener(el._handlers[name].event, el._handlers[name].fn);
        if (value) {
          el.addEventListener(event, value);
          el._handlers[name] = { event, fn: value };
        } else delete el._handlers[name];
      } else if (name === "style") {
        el.removeAttribute("style");
        for (const [k, v] of Object.entries(value || {})) el.style[k] = typeof v === "number" && !["opacity", "zIndex", "flex", "flexGrow", "flexShrink", "order"].includes(k) ? v + "px" : v;
      } else {
        const a = attributes[name] ?? name;
        if (value == null || value === false && !a.startsWith("aria-") && !a.startsWith("data-")) el.removeAttribute(a);
        else el.setAttribute(a, value === true && !a.startsWith("aria-") && !a.startsWith("data-") ? "" : String(value));
      }
    }
    if (props.ref) {
      if (typeof props.ref === "function") props.ref(el);
      else props.ref.current = el;
    }
  }
  function patch(parent, nodes, svg = false) {
    const previous = Array.from(parent.childNodes), keyed = new Map(previous.map((n) => [n._key, n]));
    const used = /* @__PURE__ */ new Set();
    nodes.forEach((v, i) => {
      let node = keyed.get(v.key);
      if (!node || node._type !== v.type) {
        node = v.type === "#text" ? document.createTextNode(v.value) : svg || v.type === "svg" ? document.createElementNS("http://www.w3.org/2000/svg", v.type) : document.createElement(v.type);
        node._type = v.type;
        node._key = v.key;
      }
      used.add(node);
      if (parent.childNodes[i] !== node) parent.insertBefore(node, parent.childNodes[i] || null);
      if (v.type === "#text") {
        if (node.nodeValue !== v.value) node.nodeValue = v.value;
      } else {
        propsToDOM(node, v.props, node._props);
        patch(node, v.children, svg || v.type === "svg");
        for (const p of ["value", "checked"]) if (p in v.props && node[p] !== v.props[p]) node[p] = v.props[p] ?? (p === "checked" ? false : "");
        node._props = v.props;
      }
    });
    previous.forEach((n) => {
      if (!used.has(n)) {
        n.remove();
      }
    });
  }
  function render() {
    pending = false;
    effects = [];
    visited = /* @__PURE__ */ new Set();
    const tree = expand(element(rootView, {}));
    patch(root, tree);
    for (const [k, s] of instances) if (!visited.has(k)) {
      s.slots.forEach((x) => x.cleanup?.());
      instances.delete(k);
    }
    const queue = effects;
    queue.forEach((fn) => fn());
  }
  function schedule() {
    if (!pending) {
      pending = true;
      queueMicrotask(render);
    }
  }
  function mount(view, container) {
    rootView = view;
    root = container;
    render();
  }
  var motion = new Proxy({}, { get: (_, tag) => tag });
  function AnimatePresence({ children }) {
    return children;
  }
  var navigationState = null;
  var currentHash = location.hash;
  function useLocation() {
    const url = new URL(currentHash.slice(1) || "/", "https://demo.local");
    return { pathname: url.pathname, search: url.search, hash: url.hash, state: navigationState };
  }
  function navigate(to, options2 = {}) {
    const before = useLocation().pathname;
    navigationState = options2.state ?? null;
    const nextHash = '#' + to;
    try {
        if (options2.replace) {
            history.replaceState(null, '', nextHash);
        } else {
            history.pushState(null, '', nextHash);
        }
    } catch(e) {
        if (options2.replace) location.replace(nextHash);
        else location.hash = to;
    }
    currentHash = nextHash;
    schedule();
    if (before !== useLocation().pathname) window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", () => {
    currentHash = location.hash;
    schedule();
    const id = useLocation().hash.slice(1);
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView(), 30);
  });
  window.addEventListener("popstate", () => {
    currentHash = location.hash;
    schedule();
  });
  function useNavigate() {
    return navigate;
  }
  function useSearchParams() {
    const l = useLocation();
    const p = useMemo(() => new URLSearchParams(l.search), [l.search]);
    return [p, (next, options2) => navigate(l.pathname + (String(new URLSearchParams(next)) ? "?" + new URLSearchParams(next) : ""), options2)];
  }
  function useParams() {
    const path = useLocation().pathname.split("/");
    return { id: path[1] === "product" ? path[2] : void 0, ref: path[1] === "order" ? path[2] : void 0 };
  }
  function Link({ to, children, onClick, ...props }) {
    return element("a", { ...props, href: "#" + to, onClick: (e) => {
      onClick?.(e);
      if (!e.defaultPrevented && !props.target && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        navigate(to);
      }
    } }, children);
  }
  function NavLink({ to, end, className, ...props }) {
    const path = useLocation().pathname;
    const active = end ? path === to : path === to || path.startsWith(to + "/");
    return element(Link, { ...props, to, "aria-current": active ? "page" : void 0, className: typeof className === "function" ? className({ isActive: active }) : className });
  }
  function Navigate({ to, replace, state }) {
    useEffect(() => navigate(to, { replace, state }), [to]);
    return null;
  }
  var outlet = null;
  function setOutlet(view) {
    outlet = view;
  }
  function Outlet() {
    return outlet;
  }
  function toast(message, options2 = {}) {
    const region = document.getElementById("notifications");
    const item = document.createElement("div");
    item.className = "toast";
    item.setAttribute("role", "status");
    const heading = document.createElement("strong");
    heading.textContent = message;
    item.append(heading);
    if (options2.description) {
      const p = document.createElement("p");
      p.textContent = options2.description;
      item.append(p);
    }
    if (options2.action) {
      const b = document.createElement("button");
      b.textContent = options2.action.label;
      b.onclick = () => {
        options2.action.onClick();
        item.remove();
      };
      item.append(b);
    }
    const close = document.createElement("button");
    close.textContent = "\xD7";
    close.setAttribute("aria-label", "Dismiss notification");
    close.onclick = () => item.remove();
    item.append(close);
    region.append(item);
    setTimeout(() => item.remove(), 5e3);
  }
  for (const kind of ["error", "success", "warning", "info"]) toast[kind] = toast;

  // original/src/utils/storage.ts
  function loadJSON(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.warn(`Could not save "${key}" to localStorage`, error);
      return false;
    }
  }
  function removeKey(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
    }
  }

  // original/src/hooks/usePersistentState.ts
  function usePersistentState(key, initial) {
    const [value, setValue] = useState(initial);
    const [loaded, setLoaded] = useState(false);
    useEffect(() => {
      if (loaded) return;
      const endpoints = {
        'techzone:products': 'api/products.php',
        'techzone:offers': 'api/offers.php',
        'techzone:shopInfo': 'api/shopInfo.php',
        'techzone:orders': 'api/orders.php',
        'techzone:cart': 'api/cart.php'
      };
      if (endpoints[key]) {
        fetch(endpoints[key])
          .then(r => {
             if (r.status === 401 && key === 'techzone:orders') return []; 
             return r.json();
          })
          .then(data => {
             if(data && !data.error) {
                setValue(data);
             }
             setLoaded(true);
          })
          .catch(e => {
             console.error(e);
             setLoaded(true);
          });
      } else {
        setLoaded(true);
      }
    }, [key, loaded]);

    // Save to localStorage as a fallback during dev
    useEffect(() => {
      saveJSON(key, value);
    }, [key, value]);

    return [value, setValue];
  }

  // original/src/data/images.ts
  var images = {
    hero: "assets/96743bcf-9d59-40ed-9369-a602930786a8.jpg",
    laptopSilver: "assets/ebdb0ba1-e4ee-4efa-bdd9-c144a94076e0.jpg",
    laptopGaming: "assets/23e8cc2d-ef3d-4147-b7ee-5cc1a047e29c.jpg",
    desktopTower: "assets/5e3a2c6f-3095-469d-960a-8539852a0002.jpg",
    monitor: "assets/32c69941-52a3-4966-ae51-b51ac1a40b0c.jpg",
    keyboardMouse: "assets/564ef3a9-6166-45a3-bec8-38efc8512aaa.jpg",
    headset: "assets/d6d06e46-9125-4141-a675-3875d930cf2e.jpg",
    allInOne: "assets/52d0e70e-509c-485b-bece-ada3c20e3b4d.jpg",
    ultrawide: "assets/07c6d42b-afa7-4157-a5a4-25321cc93c8b.jpg",
    ssdHub: "assets/e84f1120-9026-4a4a-a0b9-c9a8ca254bac.jpg"
  };

  // original/src/data/products.ts
  var seedProducts = [
    {
      id: "p-001",
      name: "Dell XPS 14 Ultrabook",
      category: "Laptops",
      brand: "Dell",
      description: "A premium 14-inch ultrabook with an aluminium chassis, all-day battery life and a sharp 3K display \u2014 built for professionals who work on the move.",
      specs: [
        { label: "Processor", value: "Intel Core Ultra 7 155H" },
        { label: "Memory", value: "16GB LPDDR5x" },
        { label: "Storage", value: "1TB NVMe SSD" },
        { label: "Display", value: '14.5" 3.2K 120Hz' },
        { label: "Weight", value: "1.68 kg" },
        { label: "OS", value: "Windows 11 Home" }
      ],
      images: [images.laptopSilver, images.hero],
      price: 685e3,
      stock: 8,
      warranty: "2 years official Dell warranty (on-site support in Colombo)",
      featured: true,
      createdAt: "2026-09-28T09:00:00.000Z"
    },
    {
      id: "p-002",
      name: "ASUS ROG Strix G16 Gaming Laptop",
      category: "Laptops",
      brand: "ASUS",
      description: "High-refresh gaming laptop with RTX graphics, a per-key RGB keyboard and an advanced cooling system for long sessions.",
      specs: [
        { label: "Processor", value: "Intel Core i9-14900HX" },
        { label: "Graphics", value: "NVIDIA GeForce RTX 4070 8GB" },
        { label: "Memory", value: "32GB DDR5" },
        { label: "Storage", value: "1TB PCIe 4.0 SSD" },
        { label: "Display", value: '16" QHD+ 240Hz' }
      ],
      images: [images.laptopGaming],
      price: 749e3,
      stock: 5,
      warranty: "2 years ASUS international warranty",
      featured: true,
      createdAt: "2026-10-02T09:00:00.000Z"
    },
    {
      id: "p-003",
      name: "Lenovo ThinkPad E14 Gen 6",
      category: "Laptops",
      brand: "Lenovo",
      description: "Reliable business laptop with the legendary ThinkPad keyboard, fingerprint reader and enterprise-grade durability.",
      specs: [
        { label: "Processor", value: "AMD Ryzen 7 7735HS" },
        { label: "Memory", value: "16GB DDR5" },
        { label: "Storage", value: "512GB SSD" },
        { label: "Display", value: '14" WUXGA IPS' },
        { label: "Ports", value: "USB-C, 2\xD7 USB-A, HDMI, RJ45" }
      ],
      images: [images.laptopSilver],
      price: 289e3,
      stock: 14,
      warranty: "1 year Lenovo warranty + 1 year TechZone service",
      featured: false,
      createdAt: "2026-08-15T09:00:00.000Z"
    },
    {
      id: "p-004",
      name: "HP Victus 15 Gaming Laptop",
      category: "Laptops",
      brand: "HP",
      description: "An affordable entry into PC gaming with dedicated RTX graphics and a 144Hz display.",
      specs: [
        { label: "Processor", value: "Intel Core i5-13420H" },
        { label: "Graphics", value: "NVIDIA GeForce RTX 3050 6GB" },
        { label: "Memory", value: "16GB DDR4" },
        { label: "Storage", value: "512GB SSD" },
        { label: "Display", value: '15.6" FHD 144Hz' }
      ],
      images: [images.laptopGaming],
      price: 365e3,
      stock: 0,
      warranty: "1 year HP warranty",
      featured: false,
      createdAt: "2026-07-20T09:00:00.000Z"
    },
    {
      id: "p-005",
      name: "Acer Swift Go 14",
      category: "Laptops",
      brand: "Acer",
      description: "Lightweight everyday laptop with a vivid OLED screen, perfect for students and home offices.",
      specs: [
        { label: "Processor", value: "Intel Core i5-1335U" },
        { label: "Memory", value: "16GB LPDDR5" },
        { label: "Storage", value: "512GB SSD" },
        { label: "Display", value: '14" 2.8K OLED' },
        { label: "Weight", value: "1.3 kg" }
      ],
      images: [images.laptopSilver],
      price: 248500,
      stock: 11,
      warranty: "1 year Acer warranty",
      featured: false,
      createdAt: "2026-09-05T09:00:00.000Z"
    },
    {
      id: "p-006",
      name: "TechZone Creator Tower R7",
      category: "Desktop Computers",
      brand: "TechZone Custom",
      description: "Custom-built in our Colombo workshop and stress-tested for 24 hours. Ideal for 4K editing, 3D work and high-end gaming.",
      specs: [
        { label: "Processor", value: "AMD Ryzen 7 7800X3D" },
        { label: "Graphics", value: "NVIDIA GeForce RTX 4070 Super 12GB" },
        { label: "Memory", value: "32GB DDR5 6000MHz" },
        { label: "Storage", value: "2TB NVMe Gen4 SSD" },
        { label: "Power supply", value: "750W 80+ Gold" },
        { label: "Cooling", value: "240mm AIO liquid cooler" }
      ],
      images: [images.desktopTower],
      price: 615e3,
      stock: 4,
      warranty: "3 years TechZone parts & labour warranty",
      featured: true,
      createdAt: "2026-10-06T09:00:00.000Z"
    },
    {
      id: "p-007",
      name: "HP All-in-One 27",
      category: "Desktop Computers",
      brand: "HP",
      description: "A clean, space-saving all-in-one with a 27-inch screen, pop-up webcam and wireless keyboard and mouse included.",
      specs: [
        { label: "Processor", value: "Intel Core i7-1355U" },
        { label: "Memory", value: "16GB DDR4" },
        { label: "Storage", value: "1TB SSD" },
        { label: "Display", value: '27" FHD IPS touch' },
        { label: "In the box", value: "Wireless keyboard & mouse" }
      ],
      images: [images.allInOne],
      price: 335e3,
      stock: 6,
      warranty: "1 year HP warranty",
      featured: true,
      createdAt: "2026-09-12T09:00:00.000Z"
    },
    {
      id: "p-008",
      name: "Lenovo IdeaCentre Tower",
      category: "Desktop Computers",
      brand: "Lenovo",
      description: "Compact, quiet desktop for family and office use, with room to upgrade memory and storage.",
      specs: [
        { label: "Processor", value: "Intel Core i5-13400" },
        { label: "Memory", value: "8GB DDR4" },
        { label: "Storage", value: "512GB SSD" },
        { label: "Graphics", value: "Intel UHD 730" }
      ],
      images: [images.desktopTower],
      price: 189900,
      stock: 9,
      warranty: "1 year Lenovo warranty",
      featured: false,
      createdAt: "2026-06-30T09:00:00.000Z"
    },
    {
      id: "p-009",
      name: 'Dell UltraSharp 27" QHD Monitor',
      category: "Monitors",
      brand: "Dell",
      description: "Factory-calibrated QHD monitor with a USB-C hub, perfect for colour-accurate work and clean single-cable setups.",
      specs: [
        { label: "Size", value: "27 inch" },
        { label: "Resolution", value: "2560 \xD7 1440 (QHD)" },
        { label: "Panel", value: "IPS Black, 120Hz" },
        { label: "Connectivity", value: "USB-C 90W, HDMI, DisplayPort" }
      ],
      images: [images.monitor],
      price: 168e3,
      stock: 12,
      warranty: "3 years Dell premium panel warranty",
      featured: true,
      createdAt: "2026-09-20T09:00:00.000Z"
    },
    {
      id: "p-010",
      name: 'Samsung Odyssey G5 34" Ultrawide',
      category: "Monitors",
      brand: "Samsung",
      description: "Immersive 1000R curved ultrawide with a 165Hz refresh rate for gaming and multitasking.",
      specs: [
        { label: "Size", value: "34 inch curved (1000R)" },
        { label: "Resolution", value: "3440 \xD7 1440 (UWQHD)" },
        { label: "Refresh rate", value: "165Hz, 1ms" },
        { label: "HDR", value: "HDR10" }
      ],
      images: [images.ultrawide],
      price: 172500,
      stock: 3,
      warranty: "2 years Samsung warranty",
      featured: false,
      createdAt: "2026-10-01T09:00:00.000Z"
    },
    {
      id: "p-011",
      name: 'LG 24" Full HD IPS Monitor',
      category: "Monitors",
      brand: "LG",
      description: "Slim, borderless everyday monitor with accurate IPS colours and eye-comfort features.",
      specs: [
        { label: "Size", value: "24 inch" },
        { label: "Resolution", value: "1920 \xD7 1080" },
        { label: "Refresh rate", value: "100Hz" },
        { label: "Ports", value: "HDMI, VGA" }
      ],
      images: [images.monitor],
      price: 38900,
      stock: 25,
      warranty: "2 years LG warranty",
      featured: false,
      createdAt: "2026-05-10T09:00:00.000Z"
    },
    {
      id: "p-012",
      name: "Logitech MK470 Slim Wireless Combo",
      category: "Accessories",
      brand: "Logitech",
      description: "Low-profile wireless keyboard and mouse with quiet keys and a single USB receiver.",
      specs: [
        { label: "Connection", value: "2.4GHz USB receiver" },
        { label: "Battery life", value: "Up to 36 months (keyboard)" },
        { label: "Layout", value: "US English, compact" }
      ],
      images: [images.keyboardMouse],
      price: 17500,
      stock: 30,
      warranty: "1 year Logitech warranty",
      featured: true,
      createdAt: "2026-08-01T09:00:00.000Z"
    },
    {
      id: "p-013",
      name: "HyperX Cloud III Wireless Headset",
      category: "Accessories",
      brand: "HyperX",
      description: "Comfortable wireless gaming headset with 120-hour battery life and a detachable noise-cancelling mic.",
      specs: [
        { label: "Connection", value: "2.4GHz wireless, USB-C" },
        { label: "Battery life", value: "Up to 120 hours" },
        { label: "Drivers", value: "53mm angled" }
      ],
      images: [images.headset],
      price: 46900,
      stock: 2,
      warranty: "2 years HyperX warranty",
      featured: false,
      createdAt: "2026-09-25T09:00:00.000Z"
    },
    {
      id: "p-014",
      name: "Samsung T7 Portable SSD 1TB",
      category: "Accessories",
      brand: "Samsung",
      description: "Pocket-sized external SSD with transfer speeds up to 1,050 MB/s and a shock-resistant metal body.",
      specs: [
        { label: "Capacity", value: "1TB" },
        { label: "Interface", value: "USB 3.2 Gen 2 (USB-C)" },
        { label: "Speed", value: "Up to 1,050 MB/s read" }
      ],
      images: [images.ssdHub],
      price: 34500,
      stock: 18,
      warranty: "3 years Samsung warranty",
      featured: false,
      createdAt: "2026-07-11T09:00:00.000Z"
    },
    {
      id: "p-015",
      name: "Anker 7-in-1 USB-C Hub",
      category: "Accessories",
      brand: "Anker",
      description: "Expand a single USB-C port into 4K HDMI, USB-A, SD card reader and 100W pass-through charging.",
      specs: [
        { label: "Ports", value: "HDMI 4K, 2\xD7 USB-A, USB-C PD, SD, microSD" },
        { label: "Charging", value: "100W pass-through" }
      ],
      images: [images.ssdHub],
      price: 12900,
      stock: 0,
      warranty: "18 months Anker warranty",
      featured: false,
      createdAt: "2026-06-02T09:00:00.000Z"
    },
    {
      id: "p-016",
      name: "Logitech MX Keys S Keyboard",
      category: "Accessories",
      brand: "Logitech",
      description: "Advanced wireless keyboard with smart backlighting and multi-device switching for up to three computers.",
      specs: [
        { label: "Connection", value: "Bluetooth, Logi Bolt" },
        { label: "Backlight", value: "Smart proximity backlighting" },
        { label: "Battery", value: "USB-C rechargeable" }
      ],
      images: [images.keyboardMouse],
      price: 39500,
      stock: 7,
      warranty: "1 year Logitech warranty",
      featured: false,
      createdAt: "2026-09-30T09:00:00.000Z"
    }
  ];

  // original/src/data/offers.ts
  var seedOffers = [
    {
      id: "o-001",
      title: "Back-to-Work Laptop Sale",
      description: "Save on everyday and business laptops \u2014 ready for the office, campus or home.",
      discountPercent: 10,
      productIds: ["p-001", "p-003", "p-005"],
      startDate: "2026-09-15",
      endDate: "2026-11-15",
      active: true
    },
    {
      id: "o-002",
      title: "Gaming Week",
      description: "Gaming laptops, towers, ultrawide monitors and headsets at their lowest prices this season.",
      discountPercent: 12,
      productIds: ["p-002", "p-006", "p-010", "p-013"],
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      active: true
    },
    {
      id: "o-003",
      title: "Accessory Upgrade Days",
      description: "Keyboards, storage and more to complete your setup.",
      discountPercent: 15,
      productIds: ["p-012", "p-014", "p-016"],
      startDate: "2026-10-05",
      endDate: "2026-12-31",
      active: true
    },
    {
      id: "o-004",
      title: "Year-End Monitor Clearance",
      description: "Clearance pricing on selected monitors to close out the year.",
      discountPercent: 20,
      productIds: ["p-009", "p-011"],
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      active: true
    },
    {
      id: "o-005",
      title: "Festive Desktop Deals",
      description: "Seasonal savings on family and office desktops.",
      discountPercent: 8,
      productIds: ["p-007", "p-008"],
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      active: false
    }
  ];

  // original/src/data/shopInfo.ts
  var seedShopInfo = {
    name: "TechZone",
    tagline: "Genuine laptops, desktops and accessories with full warranty \u2014 delivered island-wide.",
    intro: "TechZone is a Colombo-based computer store helping students, professionals, gamers and businesses across Sri Lanka find the right technology. We stock leading brands and build custom desktops in our own workshop.",
    mission: "To make quality computing accessible to everyone in Sri Lanka through honest advice, fair prices and dependable after-sales support.",
    quality: "Every product we sell is brand-new, genuine and covered by an official manufacturer or TechZone warranty. Our in-house service centre handles warranty claims, repairs and upgrades, so you always have a local team to call.",
    reasons: [
      "100% genuine products with official warranty",
      "Island-wide delivery, free on orders over LKR 100,000",
      "In-house technicians for setup, upgrades and repairs",
      "Friendly, no-pressure advice from people who use the gear",
      "Flexible payment: card or cash on delivery"
    ],
    phone: "+94 11 234 5678",
    email: "hello@techzone.lk",
    address: "No. 45, Galle Road, Colombo 03, Sri Lanka",
    hours: "Monday \u2013 Friday: 9:30 AM \u2013 7:00 PM\nSaturday: 10:00 AM \u2013 6:00 PM\nSunday & Poya days: Closed"
  };

  // original/src/utils/id.ts
  function createId(prefix) {
    return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
  function generateOrderRef(date = /* @__PURE__ */ new Date()) {
    const y = String(date.getFullYear()).slice(2);
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `TZ-${y}${m}${d}-${rand}`;
  }

  // original/src/contexts/StoreContext.tsx
  var StoreContext = createContext(null);
  var KEYS = {
    products: "techzone:products",
    offers: "techzone:offers",
    orders: "techzone:orders",
    shopInfo: "techzone:shopInfo"
  };
  function StoreProvider({ children }) {
    const [products, setProducts] = usePersistentState(KEYS.products, seedProducts);
    const [offers, setOffers] = usePersistentState(KEYS.offers, seedOffers);
    const [orders, setOrders] = usePersistentState(KEYS.orders, []);
    const [shopInfo, setShopInfo] = usePersistentState(KEYS.shopInfo, seedShopInfo);
    const getProduct = useCallback((id) => products.find((p) => p.id === id), [products]);
    const addProduct = useCallback(
      (input) => {
        const product = { ...input, id: createId("p"), createdAt: (/* @__PURE__ */ new Date()).toISOString() };
        fetch('api/products.php', { method: 'POST', body: JSON.stringify(product) });
        setProducts((prev) => [product, ...prev]);
        return product;
      },
      [setProducts]
    );
    const updateProduct = useCallback(
      (id, input) => {
        fetch('api/products.php?id=' + id, { method: 'PUT', body: JSON.stringify(input) });
        setProducts((prev) => prev.map((p) => p.id === id ? { ...p, ...input } : p));
      },
      [setProducts]
    );
    const deleteProduct = useCallback(
      (id) => {
        fetch('api/products.php?id=' + id, { method: 'DELETE' });
        setProducts((prev) => prev.filter((p) => p.id !== id));
        setOffers((prev) => prev.map((o) => ({ ...o, productIds: o.productIds.filter((pid) => pid !== id) })));
      },
      [setProducts, setOffers]
    );
    const addOffer = useCallback(
      (input) => {
        const offer = { ...input, id: createId("o") };
        fetch('api/offers.php', { method: 'POST', body: JSON.stringify(offer) });
        setOffers((prev) => [offer, ...prev]);
        return offer;
      },
      [setOffers]
    );
    const updateOffer = useCallback(
      (id, input) => {
        fetch('api/offers.php?id=' + id, { method: 'PUT', body: JSON.stringify(input) });
        setOffers((prev) => prev.map((o) => o.id === id ? { ...input, id } : o));
      },
      [setOffers]
    );
    const toggleOffer = useCallback(
      (id) => {
        setOffers((prev) => {
          const newOffers = prev.map((o) => o.id === id ? { ...o, active: !o.active } : o);
          const updatedOffer = newOffers.find(o => o.id === id);
          if (updatedOffer) {
            fetch('api/offers.php?id=' + id, { method: 'PUT', body: JSON.stringify(updatedOffer) });
          }
          return newOffers;
        });
      },
      [setOffers]
    );
    const deleteOffer = useCallback((id) => {
      fetch('api/offers.php?id=' + id, { method: 'DELETE' });
      setOffers((prev) => prev.filter((o) => o.id !== id));
    }, [setOffers]);
    const placeOrder = useCallback(
      (order) => {
        fetch('api/orders.php', { method: 'POST', body: JSON.stringify(order) });
        setOrders((prev) => [order, ...prev]);
        setProducts(
          (prev) => prev.map((p) => {
            const item = order.items.find((i) => i.productId === p.id);
            return item ? { ...p, stock: Math.max(0, p.stock - item.quantity) } : p;
          })
        );
      },
      [setOrders, setProducts]
    );
    const updateOrder = useCallback(
      (ref, patch2) => {
        const existing = orders.find((o) => o.ref === ref);
        if (!existing) return;
        if (patch2.status === "Cancelled" && existing.status !== "Cancelled") {
          setProducts(
            (prev) => prev.map((p) => {
              const item = existing.items.find((i) => i.productId === p.id);
              return item ? { ...p, stock: p.stock + item.quantity } : p;
            })
          );
        }
        fetch('api/orders.php?ref=' + ref, { method: 'PUT', body: JSON.stringify(patch2) });
        setOrders((prev) => prev.map((o) => o.ref === ref ? { ...o, ...patch2 } : o));
      },
      [orders, setOrders, setProducts]
    );
    const updateShopInfo = useCallback((info) => {
      fetch('api/shopInfo.php', { method: 'PUT', body: JSON.stringify(info) });
      setShopInfo(info);
    }, [setShopInfo]);
    const resetDemoData = useCallback(() => {
      setProducts(seedProducts);
      setOffers(seedOffers);
      setOrders([]);
      setShopInfo(seedShopInfo);
    }, [setProducts, setOffers, setOrders, setShopInfo]);
    const value = useMemo(
      () => ({
        products,
        offers,
        orders,
        shopInfo,
        getProduct,
        addProduct,
        updateProduct,
        deleteProduct,
        addOffer,
        updateOffer,
        toggleOffer,
        deleteOffer,
        placeOrder,
        updateOrder,
        updateShopInfo,
        resetDemoData
      }),
      [
        products,
        offers,
        orders,
        shopInfo,
        getProduct,
        addProduct,
        updateProduct,
        deleteProduct,
        addOffer,
        updateOffer,
        toggleOffer,
        deleteOffer,
        placeOrder,
        updateOrder,
        updateShopInfo,
        resetDemoData
      ]
    );
    return /* @__PURE__ */ element(StoreContext.Provider, { value }, children);
  }
  function useStore() {
    const ctx = useContext(StoreContext);
    if (!ctx) throw new Error("useStore must be used within StoreProvider");
    return ctx;
  }

  // original/src/utils/pricing.ts
  var DELIVERY_FEE = 750;
  var FREE_DELIVERY_THRESHOLD = 1e5;
  var LOW_STOCK_THRESHOLD = 5;
  function startOfDay(date) {
    return /* @__PURE__ */ new Date(`${date}T00:00:00`);
  }
  function endOfDay(date) {
    return /* @__PURE__ */ new Date(`${date}T23:59:59`);
  }
  function getOfferState(offer, now = /* @__PURE__ */ new Date()) {
    if (!offer.active) return "Inactive";
    if (now < startOfDay(offer.startDate)) return "Scheduled";
    if (now > endOfDay(offer.endDate)) return "Expired";
    return "Live";
  }
  function isOfferLive(offer) {
    return getOfferState(offer) === "Live";
  }
  function getBestOffer(productId, offers) {
    let best = null;
    for (const offer of offers) {
      if (!offer.productIds.includes(productId) || !isOfferLive(offer)) continue;
      if (!best || offer.discountPercent > best.discountPercent) best = offer;
    }
    return best;
  }
  function applyDiscount(price, percent) {
    return Math.round(price * (1 - percent / 100));
  }
  function getEffectivePrice(product, offers) {
    const offer = getBestOffer(product.id, offers);
    return offer ? applyDiscount(product.price, offer.discountPercent) : product.price;
  }
  function summarizeLines(lines) {
    let subtotal = 0;
    let discounted = 0;
    let units = 0;
    for (const line of lines) {
      subtotal += line.originalPrice * line.quantity;
      discounted += line.unitPrice * line.quantity;
      units += line.quantity;
    }
    const deliveryFee = units === 0 || discounted >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
    return { subtotal, discount: subtotal - discounted, deliveryFee, total: discounted + deliveryFee, units };
  }

  // original/src/contexts/CartContext.tsx
  var CartContext = createContext(null);
  function CartProvider({ children }) {
    const { products, offers } = useStore();
    const navigate2 = useNavigate();
    const [items, setItems] = usePersistentState("techzone:cart", []);
    const lines = useMemo(
      () => items.flatMap((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) return [];
        const available = product.stock > 0;
        const quantity = available ? Math.max(1, Math.min(item.quantity, product.stock)) : item.quantity;
        const unitPrice = getEffectivePrice(product, offers);
        return [
          {
            product,
            quantity,
            selected: item.selected && available,
            available,
            unitPrice,
            originalPrice: product.price,
            lineTotal: unitPrice * quantity,
            offer: getBestOffer(product.id, offers)
          }
        ];
      }),
      [items, products, offers]
    );
    const selectedLines = useMemo(() => lines.filter((l) => l.selected), [lines]);
    const selectedSummary = useMemo(() => summarizeLines(selectedLines), [selectedLines]);
    const totalUnits = useMemo(() => lines.reduce((sum, l) => sum + l.quantity, 0), [lines]);
    const quantityInCart = useCallback(
      (productId) => lines.find((l) => l.product.id === productId)?.quantity ?? 0,
      [lines]
    );
    const addToCart = useCallback(
      (productId, quantity = 1) => {
        const product = products.find((p) => p.id === productId);
        if (!product) return false;
        if (product.stock <= 0) {
          toast.error(`${product.name} is out of stock.`);
          return false;
        }
        const existing = items.find((i) => i.productId === productId)?.quantity ?? 0;
        if (existing >= product.stock) {
          toast.error(`You already have all ${product.stock} available in your cart.`);
          return false;
        }
        const next = Math.min(existing + quantity, product.stock);
        setItems((prev) => {
          const found = prev.find((i) => i.productId === productId);
          if (found) return prev.map((i) => i.productId === productId ? { ...i, quantity: next, selected: true } : i);
          return [...prev, { productId, quantity: next, selected: true }];
        });
        const capped = existing + quantity > product.stock;
        const message = capped ? `Only ${product.stock} available \u2014 quantity set to the maximum.` : "Added to cart";
        (capped ? toast.warning : toast.success)(message, {
          description: product.name,
          action: { label: "View cart", onClick: () => navigate2("/cart") }
        });
        return true;
      },
      [products, items, setItems, navigate2]
    );
    const setQuantity = useCallback(
      (productId, quantity) => {
        const product = products.find((p) => p.id === productId);
        if (!product) return;
        const clamped = Math.max(1, Math.min(Math.floor(quantity) || 1, Math.max(product.stock, 1)));
        if (quantity > product.stock) toast.warning(`Only ${product.stock} in stock for ${product.name}.`);
        setItems((prev) => prev.map((i) => i.productId === productId ? { ...i, quantity: clamped } : i));
      },
      [products, setItems]
    );
    const removeItem = useCallback(
      (productId) => {
        const name = products.find((p) => p.id === productId)?.name;
        setItems((prev) => prev.filter((i) => i.productId !== productId));
        toast(`Removed from cart`, { description: name });
      },
      [products, setItems]
    );
    const toggleSelected = useCallback(
      (productId) => setItems((prev) => prev.map((i) => i.productId === productId ? { ...i, selected: !i.selected } : i)),
      [setItems]
    );
    const setAllSelected = useCallback(
      (selected) => setItems((prev) => prev.map((i) => ({ ...i, selected }))),
      [setItems]
    );
    const removeItems = useCallback(
      (productIds) => setItems((prev) => prev.filter((i) => !productIds.includes(i.productId))),
      [setItems]
    );
    const value = useMemo(
      () => ({
        lines,
        selectedLines,
        selectedSummary,
        totalUnits,
        quantityInCart,
        addToCart,
        setQuantity,
        removeItem,
        toggleSelected,
        setAllSelected,
        removeItems
      }),
      [lines, selectedLines, selectedSummary, totalUnits, quantityInCart, addToCart, setQuantity, removeItem, toggleSelected, setAllSelected, removeItems]
    );
    return /* @__PURE__ */ element(CartContext.Provider, { value }, children);
  }
  function useCart() {
    const ctx = useContext(CartContext);
    if (!ctx) throw new Error("useCart must be used within CartProvider");
    return ctx;
  }

  // original/src/utils/auth.ts
  var DEMO_ADMIN = {
    email: "admin@techzone.lk",
    password: "Admin@123"
  };
  var SESSION_KEY = "techzone:adminSession";
  var SESSION_HOURS = 8;
  async function loginAdmin(email, password) {
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    if (email.trim().toLowerCase() !== DEMO_ADMIN.email || password !== DEMO_ADMIN.password) {
      throw new Error("Incorrect email or password.");
    }
    const session = {
      email: DEMO_ADMIN.email,
      name: "Store Admin",
      token: `demo-${Math.random().toString(36).slice(2)}`,
      expiresAt: Date.now() + SESSION_HOURS * 60 * 60 * 1e3
    };
    saveJSON(SESSION_KEY, session);
    return session;
  }
  function getStoredSession() {
    const session = loadJSON(SESSION_KEY, null);
    if (!session || session.expiresAt < Date.now()) {
      removeKey(SESSION_KEY);
      return null;
    }
    return session;
  }
  function logoutAdmin() {
    removeKey(SESSION_KEY);
  }

  // original/src/contexts/AuthContext.tsx
  var AuthContext = createContext(null);
  function AuthProvider({ children }) {
    const [session, setSession] = useState(() => getStoredSession());
    const login = useCallback(async (email, password) => {
      const next = await loginAdmin(email, password);
      setSession(next);
    }, []);
    const logout = useCallback(() => {
      logoutAdmin();
      setSession(null);
    }, []);
    const value = useMemo(() => ({ session, login, logout }), [session, login, logout]);
    return /* @__PURE__ */ element(AuthContext.Provider, { value }, children);
  }
  function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error("useAuth must be used within AuthProvider");
    return ctx;
  }

  // converter/icons.js
  function CpuIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M12 20v2" }], ["path", { "d": "M12 2v2" }], ["path", { "d": "M17 20v2" }], ["path", { "d": "M17 2v2" }], ["path", { "d": "M2 12h2" }], ["path", { "d": "M2 17h2" }], ["path", { "d": "M2 7h2" }], ["path", { "d": "M20 12h2" }], ["path", { "d": "M20 17h2" }], ["path", { "d": "M20 7h2" }], ["path", { "d": "M7 20v2" }], ["path", { "d": "M7 2v2" }], ["rect", { "x": "4", "y": "4", "width": "16", "height": "16", "rx": "2" }], ["rect", { "x": "8", "y": "8", "width": "8", "height": "8", "rx": "1" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function MenuIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M4 5h16" }], ["path", { "d": "M4 12h16" }], ["path", { "d": "M4 19h16" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ShoppingCartIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["circle", { "cx": "8", "cy": "21", "r": "1" }], ["circle", { "cx": "19", "cy": "21", "r": "1" }], ["path", { "d": "M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function XIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M18 6 6 18" }], ["path", { "d": "m6 6 12 12" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ArrowRightIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M5 12h14" }], ["path", { "d": "m12 5 7 7-7 7" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function MinusIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M5 12h14" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function PlusIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M5 12h14" }], ["path", { "d": "M12 5v14" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function PencilIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" }], ["path", { "d": "m15 5 4 4" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function Trash2Icon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M10 11v6" }], ["path", { "d": "M14 11v6" }], ["path", { "d": "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }], ["path", { "d": "M3 6h18" }], ["path", { "d": "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ReceiptIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M12 17V7" }], ["path", { "d": "M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" }], ["path", { "d": "M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function SearchIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "m21 21-4.34-4.34" }], ["circle", { "cx": "11", "cy": "11", "r": "8" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ImageIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["rect", { "width": "18", "height": "18", "x": "3", "y": "3", "rx": "2", "ry": "2" }], ["circle", { "cx": "9", "cy": "9", "r": "2" }], ["path", { "d": "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function UploadIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M12 3v12" }], ["path", { "d": "m17 8-5-5-5 5" }], ["path", { "d": "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function EyeIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" }], ["circle", { "cx": "12", "cy": "12", "r": "3" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function CheckIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M20 6 9 17l-5-5" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function BanknoteIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["rect", { "width": "20", "height": "12", "x": "2", "y": "6", "rx": "2" }], ["circle", { "cx": "12", "cy": "12", "r": "2" }], ["path", { "d": "M6 12h.01M18 12h.01" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function CreditCardIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["rect", { "width": "20", "height": "14", "x": "2", "y": "5", "rx": "2" }], ["line", { "x1": "2", "x2": "22", "y1": "10", "y2": "10" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function FlaskConicalIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2" }], ["path", { "d": "M6.453 15h11.094" }], ["path", { "d": "M8.5 2h7" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function AlertCircleIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["circle", { "cx": "12", "cy": "12", "r": "10" }], ["line", { "x1": "12", "x2": "12", "y1": "8", "y2": "12" }], ["line", { "x1": "12", "x2": "12.01", "y1": "16", "y2": "16" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function Loader2Icon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M21 12a9 9 0 1 1-6.219-8.56" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function LockIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["rect", { "width": "18", "height": "11", "x": "3", "y": "11", "rx": "2", "ry": "2" }], ["path", { "d": "M7 11V7a5 5 0 0 1 10 0v4" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ClockIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["circle", { "cx": "12", "cy": "12", "r": "10" }], ["path", { "d": "M12 6v6l4 2" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function MailIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" }], ["rect", { "x": "2", "y": "4", "width": "20", "height": "16", "rx": "2" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function MapPinIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" }], ["circle", { "cx": "12", "cy": "10", "r": "3" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function PhoneIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ExternalLinkIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M15 3h6v6" }], ["path", { "d": "M10 14 21 3" }], ["path", { "d": "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function FileTextIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }], ["path", { "d": "M14 2v5a1 1 0 0 0 1 1h5" }], ["path", { "d": "M10 9H8" }], ["path", { "d": "M16 13H8" }], ["path", { "d": "M16 17H8" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function LayoutDashboardIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["rect", { "width": "7", "height": "9", "x": "3", "y": "3", "rx": "1" }], ["rect", { "width": "7", "height": "5", "x": "14", "y": "3", "rx": "1" }], ["rect", { "width": "7", "height": "9", "x": "14", "y": "12", "rx": "1" }], ["rect", { "width": "7", "height": "5", "x": "3", "y": "16", "rx": "1" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function LogOutIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "m16 17 5-5-5-5" }], ["path", { "d": "M21 12H9" }], ["path", { "d": "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function PackageIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" }], ["path", { "d": "M12 22V12" }], ["polyline", { "points": "3.29 7 12 12 20.71 7" }], ["path", { "d": "m7.5 4.27 9 5.15" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function TagIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" }], ["circle", { "cx": "7.5", "cy": "7.5", "r": ".5", "fill": "currentColor" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function EyeOffIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" }], ["path", { "d": "M14.084 14.158a3 3 0 0 1-4.242-4.242" }], ["path", { "d": "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" }], ["path", { "d": "m2 2 20 20" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function KeyRoundIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" }], ["circle", { "cx": "16.5", "cy": "7.5", "r": ".5", "fill": "currentColor" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ShieldCheckIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }], ["path", { "d": "m9 12 2 2 4-4" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function CompassIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["circle", { "cx": "12", "cy": "12", "r": "10" }], ["path", { "d": "m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function CalendarIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M8 2v4" }], ["path", { "d": "M16 2v4" }], ["rect", { "width": "18", "height": "18", "x": "3", "y": "4", "rx": "2" }], ["path", { "d": "M3 10h18" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function CheckCircle2Icon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["circle", { "cx": "12", "cy": "12", "r": "10" }], ["path", { "d": "m9 12 2 2 4-4" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function FileSearchIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }], ["path", { "d": "M14 2v5a1 1 0 0 0 1 1h5" }], ["circle", { "cx": "11.5", "cy": "14.5", "r": "2.5" }], ["path", { "d": "M13.3 16.3 15 18" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function ChevronRightIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "m9 18 6-6-6-6" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function PackageXIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M12 22V12" }], ["path", { "d": "m16.5 14.5 5 5" }], ["path", { "d": "m16.5 19.5 5-5" }], ["path", { "d": "M21 10.5V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l.13-.074" }], ["path", { "d": "M3.29 7 12 12l8.71-5" }], ["path", { "d": "m7.5 4.27 8.997 5.148" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function TruckIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" }], ["path", { "d": "M15 18H9" }], ["path", { "d": "M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" }], ["circle", { "cx": "17", "cy": "18", "r": "2" }], ["circle", { "cx": "7", "cy": "18", "r": "2" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function SearchXIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "m13.5 8.5-5 5" }], ["path", { "d": "m8.5 8.5 5 5" }], ["circle", { "cx": "11", "cy": "11", "r": "8" }], ["path", { "d": "m21 21-4.3-4.3" }]].map(([tag, attrs]) => element(tag, attrs)));
  }
  function SlidersHorizontalIcon(props) {
    return element("svg", { xmlns: "http://www.w3.org/2000/svg", width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", ...props }, [["path", { "d": "M10 5H3" }], ["path", { "d": "M12 19H3" }], ["path", { "d": "M14 3v4" }], ["path", { "d": "M16 17v4" }], ["path", { "d": "M21 12h-9" }], ["path", { "d": "M21 19h-5" }], ["path", { "d": "M21 5h-7" }], ["path", { "d": "M8 10v4" }], ["path", { "d": "M8 12H3" }]].map(([tag, attrs]) => element(tag, attrs)));
  }

  // original/src/components/Header.tsx
  var links = [
    { to: "/", label: "Home", end: true },
    { to: "/shop", label: "Shop", end: false },
    { to: "/offers", label: "Offers", end: false },
    { to: "/about", label: "About Us", end: false }
  ];
  function navClass({ isActive }) {
    return `rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${isActive ? "bg-brand-50 text-brand-700" : "text-navy/80 hover:bg-brand-50 hover:text-brand-700"}`;
  }
  function Header() {
    const { shopInfo } = useStore();
    const { totalUnits } = useCart();
    const { session } = useAuth();
    const [open, setOpen] = useState(false);
    const location2 = useLocation();
    useEffect(() => setOpen(false), [location2.pathname]);
    const adminLink = session ? { to: "/admin", label: "Admin Panel" } : { to: "/admin/login", label: "Admin Login" };
    return /* @__PURE__ */ element("header", { className: "sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur" }, /* @__PURE__ */ element("div", { className: "container-page flex h-16 items-center justify-between gap-4" }, /* @__PURE__ */ element(Link, { to: "/", className: "flex items-center gap-2 rounded-lg", "aria-label": `${shopInfo.name} home` }, /* @__PURE__ */ element("span", { className: "grid h-9 w-9 place-items-center rounded-lg bg-brand-600 text-white" }, /* @__PURE__ */ element(CpuIcon, { className: "h-5 w-5", "aria-hidden": "true" })), /* @__PURE__ */ element("span", { className: "text-lg font-extrabold tracking-tight text-navy" }, shopInfo.name)), /* @__PURE__ */ element("nav", { "aria-label": "Main", className: "hidden items-center gap-1 md:flex" }, links.map(
      (l) => /* @__PURE__ */ element(NavLink, { key: l.to, to: l.to, end: l.end, className: navClass }, l.label)
    )), /* @__PURE__ */ element("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ element(
      NavLink,
      {
        to: "/cart",
        className: ({ isActive }) => `relative inline-flex items-center gap-2 ${navClass({ isActive })}`,
        "aria-label": `Cart, ${totalUnits} ${totalUnits === 1 ? "item" : "items"}`
      },
      /* @__PURE__ */ element(ShoppingCartIcon, { className: "h-5 w-5", "aria-hidden": "true" }),
      /* @__PURE__ */ element("span", { className: "hidden sm:inline" }, "Cart"),
      totalUnits > 0 && /* @__PURE__ */ element("span", { className: "grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-600 px-1.5 text-[11px] font-bold text-white" }, totalUnits)
    ), /* @__PURE__ */ element(NavLink, { to: adminLink.to, className: "btn-secondary btn-sm hidden md:inline-flex" }, adminLink.label), /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        className: "btn-ghost p-2 md:hidden",
        onClick: () => setOpen((v) => !v),
        "aria-expanded": open,
        "aria-controls": "mobile-nav",
        "aria-label": open ? "Close menu" : "Open menu"
      },
      open ? /* @__PURE__ */ element(XIcon, { className: "h-5 w-5" }) : /* @__PURE__ */ element(MenuIcon, { className: "h-5 w-5" })
    ))), /* @__PURE__ */ element(AnimatePresence, { initial: false }, open && /* @__PURE__ */ element(
      motion.nav,
      {
        id: "mobile-nav",
        "aria-label": "Mobile",
        className: "overflow-hidden border-t border-line bg-white md:hidden",
        initial: { height: 0, opacity: 0 },
        animate: { height: "auto", opacity: 1 },
        exit: { height: 0, opacity: 0 },
        transition: { duration: 0.2, ease: [0.23, 1, 0.32, 1] }
      },
      /* @__PURE__ */ element("div", { className: "container-page flex flex-col gap-1 py-3" }, links.map(
        (l) => /* @__PURE__ */ element(NavLink, { key: l.to, to: l.to, end: l.end, className: navClass }, l.label)
      ), /* @__PURE__ */ element(NavLink, { to: "/cart", className: navClass }, "Cart ", totalUnits > 0 ? `(${totalUnits})` : ""), /* @__PURE__ */ element(NavLink, { to: adminLink.to, className: navClass }, adminLink.label))
    )));
  }

  // original/src/data/categories.ts
  var categories = [
    { name: "Laptops", description: "Ultrabooks, business and gaming", image: images.laptopSilver },
    { name: "Desktop Computers", description: "Towers, custom builds and all-in-ones", image: images.desktopTower },
    { name: "Monitors", description: "Office, creator and ultrawide", image: images.monitor },
    { name: "Accessories", description: "Keyboards, audio, storage and hubs", image: images.keyboardMouse }
  ];

  // original/src/components/Footer.tsx
  function Footer() {
    const { shopInfo } = useStore();
    const { session } = useAuth();
    const adminLink = session ? { to: "/admin", label: "Admin Panel" } : { to: "/admin/login", label: "Admin Login" };
    const linkClass = "rounded text-white/75 transition-colors duration-150 hover:text-white";
    return /* @__PURE__ */ element("footer", { className: "mt-20 bg-navy text-sm text-white/75" }, /* @__PURE__ */ element("div", { className: "container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr]" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("p", { className: "text-lg font-extrabold text-white" }, shopInfo.name), /* @__PURE__ */ element("p", { className: "mt-3 max-w-xs leading-relaxed" }, shopInfo.tagline)), /* @__PURE__ */ element("nav", { "aria-label": "Footer shop links" }, /* @__PURE__ */ element("h2", { className: "font-semibold text-white" }, "Shop"), /* @__PURE__ */ element("ul", { className: "mt-3 space-y-2" }, categories.map(
      (c) => /* @__PURE__ */ element("li", { key: c.name }, /* @__PURE__ */ element(Link, { to: `/shop?category=${encodeURIComponent(c.name)}`, className: linkClass }, c.name))
    ))), /* @__PURE__ */ element("nav", { "aria-label": "Footer company links" }, /* @__PURE__ */ element("h2", { className: "font-semibold text-white" }, "Company"), /* @__PURE__ */ element("ul", { className: "mt-3 space-y-2" }, /* @__PURE__ */ element("li", null, /* @__PURE__ */ element(Link, { to: "/offers", className: linkClass }, "Offers")), /* @__PURE__ */ element("li", null, /* @__PURE__ */ element(Link, { to: "/about", className: linkClass }, "About Us")), /* @__PURE__ */ element("li", null, /* @__PURE__ */ element(Link, { to: "/cart", className: linkClass }, "Cart")), /* @__PURE__ */ element("li", null, /* @__PURE__ */ element(Link, { to: adminLink.to, className: linkClass }, adminLink.label)))), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h2", { className: "font-semibold text-white" }, "Contact"), /* @__PURE__ */ element("address", { className: "mt-3 space-y-2 not-italic" }, /* @__PURE__ */ element("p", null, shopInfo.address), /* @__PURE__ */ element("p", null, /* @__PURE__ */ element("a", { href: `tel:${shopInfo.phone.replace(/\s/g, "")}`, className: linkClass }, shopInfo.phone)), /* @__PURE__ */ element("p", null, /* @__PURE__ */ element("a", { href: `mailto:${shopInfo.email}`, className: linkClass }, shopInfo.email))), /* @__PURE__ */ element("p", { className: "mt-3 whitespace-pre-line text-white/60" }, shopInfo.hours))), /* @__PURE__ */ element("div", { className: "border-t border-white/10" }, /* @__PURE__ */ element("div", { className: "container-page flex flex-col gap-2 py-5 text-xs text-white/60 sm:flex-row sm:justify-between" }, /* @__PURE__ */ element("p", null, "\xA9 ", (/* @__PURE__ */ new Date()).getFullYear(), " ", shopInfo.name, ". All prices in Sri Lankan Rupees (LKR)."), /* @__PURE__ */ element("p", null, "Demo prototype \u2014 no real payments are processed."))));
  }

  // original/src/components/StorefrontLayout.tsx
  function StorefrontLayout() {
    return /* @__PURE__ */ element("div", { className: "flex min-h-screen w-full flex-col bg-white" }, /* @__PURE__ */ element(
      "a",
      {
        href: "#main",
        className: "sr-only z-50 rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      },
      "Skip to content"
    ), /* @__PURE__ */ element(Header, null), /* @__PURE__ */ element("main", { id: "main", className: "flex-1" }, /* @__PURE__ */ element(Outlet, null)), /* @__PURE__ */ element(Footer, null));
  }

  // original/src/components/RequireAdmin.tsx
  function RequireAdmin({ children }) {
    const { session } = useAuth();
    const location2 = useLocation();
    if (!session) return /* @__PURE__ */ element(Navigate, { to: "/admin/login", replace: true, state: { from: location2.pathname + location2.search } });
    return /* @__PURE__ */ element(Fragment, null, children);
  }

  // original/src/components/ScrollToTop.tsx
  function ScrollToTop() {
    const { pathname, hash } = useLocation();
    useEffect(() => {
      if (hash) {
        const timer = window.setTimeout(() => {
          document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 60);
        return () => window.clearTimeout(timer);
      }
      window.scrollTo(0, 0);
    }, [pathname, hash]);
    return null;
  }

  // original/src/utils/date.ts
  function toDate(value) {
    return value.length === 10 ? /* @__PURE__ */ new Date(`${value}T00:00:00`) : new Date(value);
  }
  function formatDate(value) {
    return toDate(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function formatDateTime(value) {
    return toDate(value).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }
  function todayISO() {
    const d = /* @__PURE__ */ new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // original/src/utils/currency.ts
  function formatLKR(amount) {
    return `LKR ${Math.round(amount).toLocaleString("en-US")}`;
  }

  // original/src/components/PriceTag.tsx
  function PriceTag({ price, originalPrice, size = "sm" }) {
    const discounted = originalPrice !== void 0 && originalPrice > price;
    return /* @__PURE__ */ element("div", { className: "flex flex-wrap items-baseline gap-x-2 gap-y-0.5" }, /* @__PURE__ */ element("span", { className: `font-bold text-navy ${size === "lg" ? "text-3xl" : "text-lg"}` }, discounted && /* @__PURE__ */ element("span", { className: "sr-only" }, "Offer price "), formatLKR(price)), discounted && /* @__PURE__ */ element("span", { className: `text-muted line-through ${size === "lg" ? "text-base" : "text-sm"}` }, /* @__PURE__ */ element("span", { className: "sr-only" }, "Original price "), formatLKR(originalPrice)));
  }

  // original/src/components/StockStatus.tsx
  function StockStatus({ stock, showCount = false }) {
    let dot = "bg-success";
    let text = "text-success";
    let label = showCount ? `In stock (${stock} available)` : "In stock";
    if (stock <= 0) {
      dot = "bg-danger";
      text = "text-danger";
      label = "Out of stock";
    } else if (stock <= LOW_STOCK_THRESHOLD) {
      dot = "bg-warning";
      text = "text-warning";
      label = `Only ${stock} left`;
    }
    return /* @__PURE__ */ element("p", { className: `inline-flex items-center gap-1.5 text-xs font-semibold ${text}` }, /* @__PURE__ */ element("span", { className: `h-1.5 w-1.5 rounded-full ${dot}`, "aria-hidden": "true" }), label);
  }

  // original/src/components/ProductCard.tsx
  function ProductCard({ product, showOfferValidity = false }) {
    const { offers } = useStore();
    const { addToCart } = useCart();
    const offer = getBestOffer(product.id, offers);
    const price = getEffectivePrice(product, offers);
    const outOfStock = product.stock <= 0;
    return /* @__PURE__ */ element("article", { className: "lift group relative flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white shadow-card" }, /* @__PURE__ */ element("div", { className: "relative aspect-[4/3] overflow-hidden bg-surface" }, /* @__PURE__ */ element(
      "img",
      {
        src: product.images[0],
        alt: "",
        loading: "lazy",
        className: `h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] motion-reduce:transition-none ${outOfStock ? "opacity-60" : ""}`
      }
    ), offer && /* @__PURE__ */ element("span", { className: "absolute left-3 top-3 rounded-md bg-danger px-2 py-1 text-xs font-bold text-white" }, "\u2212", offer.discountPercent, "%"), outOfStock && /* @__PURE__ */ element("span", { className: "absolute right-3 top-3 rounded-md bg-navy px-2 py-1 text-xs font-semibold text-white" }, "Out of stock")), /* @__PURE__ */ element("div", { className: "flex flex-1 flex-col p-4" }, /* @__PURE__ */ element("p", { className: "text-xs font-medium text-muted" }, product.brand), /* @__PURE__ */ element("h3", { className: "mt-1 line-clamp-2 min-h-[2.75rem] text-[15px] font-semibold leading-snug text-navy" }, /* @__PURE__ */ element(
      Link,
      {
        to: `/product/${product.id}`,
        className: "after:absolute after:inset-0 after:content-[''] hover:text-brand-700 focus-visible:outline-none"
      },
      product.name
    )), /* @__PURE__ */ element("div", { className: "mt-2" }, /* @__PURE__ */ element(StockStatus, { stock: product.stock })), /* @__PURE__ */ element("div", { className: "mt-auto pt-4" }, /* @__PURE__ */ element(PriceTag, { price, originalPrice: offer ? product.price : void 0 }), showOfferValidity && offer && /* @__PURE__ */ element("p", { className: "mt-1 text-xs text-muted" }, "Offer ends ", formatDate(offer.endDate)), /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        className: "btn-primary relative z-10 mt-3 w-full",
        disabled: outOfStock,
        onClick: () => addToCart(product.id),
        "aria-label": outOfStock ? `${product.name} is out of stock` : `Add ${product.name} to cart`
      },
      /* @__PURE__ */ element(ShoppingCartIcon, { className: "h-4 w-4", "aria-hidden": "true" }),
      outOfStock ? "Out of stock" : "Add to Cart"
    ))));
  }

  // original/src/components/OfferCampaignCard.tsx
  function OfferCampaignCard({ offer }) {
    const { products } = useStore();
    const items = products.filter((p) => offer.productIds.includes(p.id));
    return /* @__PURE__ */ element("article", { className: "lift group relative flex h-full flex-col rounded-xl border border-line bg-white p-5 shadow-card" }, /* @__PURE__ */ element("div", { className: "flex items-start justify-between gap-4" }, /* @__PURE__ */ element("p", { className: "text-3xl font-extrabold tracking-tight text-brand-700" }, offer.discountPercent, "% ", /* @__PURE__ */ element("span", { className: "text-base font-semibold" }, "off")), /* @__PURE__ */ element("div", { className: "flex -space-x-2", "aria-hidden": "true" }, items.slice(0, 3).map(
      (p) => /* @__PURE__ */ element("img", { key: p.id, src: p.images[0], alt: "", className: "h-10 w-10 rounded-full border-2 border-white bg-surface object-cover" })
    ))), /* @__PURE__ */ element("h3", { className: "mt-3 text-lg font-semibold text-navy" }, /* @__PURE__ */ element(Link, { to: `/offers#${offer.id}`, className: "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none" }, offer.title)), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, offer.description), /* @__PURE__ */ element("div", { className: "mt-auto flex items-center justify-between gap-3 pt-5 text-sm" }, /* @__PURE__ */ element("span", { className: "text-muted" }, "Ends ", formatDate(offer.endDate)), /* @__PURE__ */ element("span", { className: "inline-flex items-center gap-1 font-semibold text-brand-700" }, items.length, " ", items.length === 1 ? "deal" : "deals", /* @__PURE__ */ element(ArrowRightIcon, { className: "h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5", "aria-hidden": "true" }))));
  }

  // original/src/pages/Home.tsx
  function Home() {
    const { products, offers, shopInfo } = useStore();
    const liveOffers = offers.filter(isOfferLive);
    const topOffer = [...liveOffers].sort((a, b) => b.discountPercent - a.discountPercent)[0];
    const featured = products.filter((p) => p.featured).slice(0, 8);
    return /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("section", { className: "border-b border-line bg-surface" }, /* @__PURE__ */ element("div", { className: "container-page grid items-center gap-10 py-12 lg:grid-cols-[1.05fr_1fr] lg:py-20" }, /* @__PURE__ */ element("div", null, topOffer && /* @__PURE__ */ element(Link, { to: `/offers#${topOffer.id}`, className: "inline-flex items-center gap-2 rounded text-sm font-semibold text-brand-700 hover:underline" }, /* @__PURE__ */ element(TagIcon, { className: "h-4 w-4", "aria-hidden": "true" }), topOffer.title, ": ", topOffer.discountPercent, "% off selected items"), /* @__PURE__ */ element("h1", { className: "mt-4 text-4xl font-extrabold leading-[1.05] tracking-tight text-navy sm:text-5xl lg:text-[3.5rem]" }, "The right computer for the way you work and play."), /* @__PURE__ */ element("p", { className: "mt-5 max-w-xl text-lg leading-relaxed text-muted" }, shopInfo.tagline), /* @__PURE__ */ element("div", { className: "mt-8 flex flex-wrap gap-3" }, /* @__PURE__ */ element(Link, { to: "/shop", className: "btn-primary px-6 py-3 text-base" }, "Shop Now", /* @__PURE__ */ element(ArrowRightIcon, { className: "h-4 w-4", "aria-hidden": "true" })), /* @__PURE__ */ element(Link, { to: "/offers", className: "btn-secondary px-6 py-3 text-base" }, "View offers")), /* @__PURE__ */ element("p", { className: "mt-8 text-sm text-muted" }, "Official warranty \xB7 Island-wide delivery \xB7 Cash on delivery available")), /* @__PURE__ */ element(
      "img",
      {
        src: images.hero,
        alt: "A laptop, monitor and wireless keyboard on a bright, tidy desk",
        className: "aspect-[4/3] w-full rounded-2xl object-cover shadow-lift"
      }
    ))), /* @__PURE__ */ element("section", { className: "container-page py-14 lg:py-20", "aria-labelledby": "categories-heading" }, /* @__PURE__ */ element("div", { className: "flex items-end justify-between gap-4" }, /* @__PURE__ */ element("h2", { id: "categories-heading", className: "section-title" }, "Shop by category"), /* @__PURE__ */ element(Link, { to: "/shop", className: "hidden rounded text-sm font-semibold text-brand-700 hover:underline sm:inline" }, "Browse all products")), /* @__PURE__ */ element("div", { className: "mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" }, categories.map((c) => {
      const count = products.filter((p) => p.category === c.name).length;
      return /* @__PURE__ */ element(
        Link,
        {
          key: c.name,
          to: `/shop?category=${encodeURIComponent(c.name)}`,
          className: "lift group overflow-hidden rounded-xl border border-line bg-white shadow-card"
        },
        /* @__PURE__ */ element("div", { className: "aspect-[4/3] overflow-hidden bg-surface" }, /* @__PURE__ */ element("img", { src: c.image, alt: "", className: "h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none" })),
        /* @__PURE__ */ element("div", { className: "flex items-center justify-between gap-3 p-4" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h3", { className: "font-semibold text-navy group-hover:text-brand-700" }, c.name), /* @__PURE__ */ element("p", { className: "mt-0.5 text-sm text-muted" }, c.description)), /* @__PURE__ */ element("span", { className: "shrink-0 text-xs font-medium text-muted" }, count, " items"))
      );
    }))), liveOffers.length > 0 && /* @__PURE__ */ element("section", { className: "border-y border-line bg-surface", "aria-labelledby": "offers-heading" }, /* @__PURE__ */ element("div", { className: "container-page py-14 lg:py-16" }, /* @__PURE__ */ element("div", { className: "flex items-end justify-between gap-4" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h2", { id: "offers-heading", className: "section-title" }, "Current offers"), /* @__PURE__ */ element("p", { className: "mt-2 text-muted" }, "Discounts apply automatically at checkout while the offer is valid.")), /* @__PURE__ */ element(Link, { to: "/offers", className: "hidden rounded text-sm font-semibold text-brand-700 hover:underline sm:inline" }, "See all offers")), /* @__PURE__ */ element("div", { className: "mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3" }, liveOffers.slice(0, 3).map(
      (o) => /* @__PURE__ */ element(OfferCampaignCard, { key: o.id, offer: o })
    )))), /* @__PURE__ */ element("section", { className: "container-page py-14 lg:py-20", "aria-labelledby": "featured-heading" }, /* @__PURE__ */ element("div", { className: "flex items-end justify-between gap-4" }, /* @__PURE__ */ element("h2", { id: "featured-heading", className: "section-title" }, "Featured products"), /* @__PURE__ */ element(Link, { to: "/shop", className: "rounded text-sm font-semibold text-brand-700 hover:underline" }, "View all")), /* @__PURE__ */ element("div", { className: "mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" }, featured.map(
      (p) => /* @__PURE__ */ element(ProductCard, { key: p.id, product: p })
    ))));
  }

  // original/src/hooks/useProductFilters.ts
  function categoryFromParam(value) {
    const match = categories.find((c) => c.name === value);
    return match ? [match.name] : [];
  }
  function useProductFilters() {
    const { products, offers } = useStore();
    const [searchParams] = useSearchParams();
    const categoryParam = searchParams.get("category");
    const [filters, setFilters] = useState(() => ({
      query: searchParams.get("q") ?? "",
      categories: categoryFromParam(categoryParam),
      brands: [],
      minPrice: "",
      maxPrice: "",
      inStockOnly: false,
      sort: "newest"
    }));
    useEffect(() => {
      if (categoryParam) setFilters((f) => ({ ...f, categories: categoryFromParam(categoryParam) }));
    }, [categoryParam]);
    function update(key, value) {
      setFilters((f) => ({ ...f, [key]: value }));
    }
    function toggleCategory(category) {
      setFilters((f) => ({
        ...f,
        categories: f.categories.includes(category) ? f.categories.filter((c) => c !== category) : [...f.categories, category]
      }));
    }
    function toggleBrand(brand) {
      setFilters((f) => ({
        ...f,
        brands: f.brands.includes(brand) ? f.brands.filter((b) => b !== brand) : [...f.brands, brand]
      }));
    }
    function reset() {
      setFilters((f) => ({ ...f, query: "", categories: [], brands: [], minPrice: "", maxPrice: "", inStockOnly: false }));
    }
    const brands = useMemo(() => Array.from(new Set(products.map((p) => p.brand))).sort(), [products]);
    const min = filters.minPrice === "" ? null : Number(filters.minPrice);
    const max = filters.maxPrice === "" ? null : Number(filters.maxPrice);
    const priceError = min !== null && max !== null && min > max ? "Minimum price is higher than maximum price." : null;
    const results = useMemo(() => {
      const q = filters.query.trim().toLowerCase();
      const list = products.map((product) => ({ product, price: getEffectivePrice(product, offers) })).filter(({ product, price }) => {
        if (q && !`${product.name} ${product.brand} ${product.category} ${product.description}`.toLowerCase().includes(q)) return false;
        if (filters.categories.length && !filters.categories.includes(product.category)) return false;
        if (filters.brands.length && !filters.brands.includes(product.brand)) return false;
        if (!priceError && min !== null && price < min) return false;
        if (!priceError && max !== null && price > max) return false;
        if (filters.inStockOnly && product.stock <= 0) return false;
        return true;
      });
      list.sort((a, b) => {
        if (filters.sort === "price-asc") return a.price - b.price;
        if (filters.sort === "price-desc") return b.price - a.price;
        return new Date(b.product.createdAt).getTime() - new Date(a.product.createdAt).getTime();
      });
      return list.map((r) => r.product);
    }, [products, offers, filters, min, max, priceError]);
    const activeCount = filters.categories.length + filters.brands.length + (filters.minPrice ? 1 : 0) + (filters.maxPrice ? 1 : 0) + (filters.inStockOnly ? 1 : 0);
    return { filters, update, toggleCategory, toggleBrand, reset, brands, results, activeCount, priceError };
  }

  // original/src/components/shop/ShopFilters.tsx
  var legendClass = "mb-3 text-xs font-semibold uppercase tracking-wide text-muted";
  var optionClass = "flex cursor-pointer items-center gap-2.5 rounded-md py-1 text-sm text-navy hover:text-brand-700";
  function ShopFilters({ filters, brands, activeCount, priceError, toggleCategory, toggleBrand, update, reset }) {
    const { products } = useStore();
    return /* @__PURE__ */ element("div", { className: "space-y-7" }, /* @__PURE__ */ element("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ element("h2", { className: "text-base font-semibold" }, "Filters"), activeCount > 0 && /* @__PURE__ */ element("button", { type: "button", onClick: reset, className: "rounded text-sm font-medium text-brand-700 hover:underline" }, "Clear all")), /* @__PURE__ */ element("fieldset", null, /* @__PURE__ */ element("legend", { className: legendClass }, "Category"), /* @__PURE__ */ element("div", { className: "space-y-1" }, categories.map(
      (c) => /* @__PURE__ */ element("label", { key: c.name, className: optionClass }, /* @__PURE__ */ element("input", { type: "checkbox", className: "checkbox", checked: filters.categories.includes(c.name), onChange: () => toggleCategory(c.name) }), /* @__PURE__ */ element("span", { className: "flex-1" }, c.name), /* @__PURE__ */ element("span", { className: "text-xs text-muted" }, products.filter((p) => p.category === c.name).length))
    ))), /* @__PURE__ */ element("fieldset", null, /* @__PURE__ */ element("legend", { className: legendClass }, "Brand"), /* @__PURE__ */ element("div", { className: "max-h-56 space-y-1 overflow-y-auto pr-1" }, brands.map(
      (b) => /* @__PURE__ */ element("label", { key: b, className: optionClass }, /* @__PURE__ */ element("input", { type: "checkbox", className: "checkbox", checked: filters.brands.includes(b), onChange: () => toggleBrand(b) }), /* @__PURE__ */ element("span", null, b))
    ))), /* @__PURE__ */ element("fieldset", null, /* @__PURE__ */ element("legend", { className: legendClass }, "Price (LKR)"), /* @__PURE__ */ element("div", { className: "grid grid-cols-2 gap-2" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "min-price", className: "mb-1 block text-xs text-muted" }, "Min"), /* @__PURE__ */ element(
      "input",
      {
        id: "min-price",
        type: "number",
        min: 0,
        inputMode: "numeric",
        placeholder: "0",
        className: "input py-2",
        value: filters.minPrice,
        "aria-invalid": !!priceError,
        onChange: (e) => update("minPrice", e.target.value.replace(/-/g, ""))
      }
    )), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "max-price", className: "mb-1 block text-xs text-muted" }, "Max"), /* @__PURE__ */ element(
      "input",
      {
        id: "max-price",
        type: "number",
        min: 0,
        inputMode: "numeric",
        placeholder: "Any",
        className: "input py-2",
        value: filters.maxPrice,
        "aria-invalid": !!priceError,
        onChange: (e) => update("maxPrice", e.target.value.replace(/-/g, ""))
      }
    ))), priceError && /* @__PURE__ */ element("p", { className: "field-error", role: "alert" }, priceError)), /* @__PURE__ */ element("fieldset", null, /* @__PURE__ */ element("legend", { className: legendClass }, "Availability"), /* @__PURE__ */ element("label", { className: optionClass }, /* @__PURE__ */ element("input", { type: "checkbox", className: "checkbox", checked: filters.inStockOnly, onChange: (e) => update("inStockOnly", e.target.checked) }), /* @__PURE__ */ element("span", null, "In stock only"))));
  }

  // original/src/components/EmptyState.tsx
  function EmptyState({
    icon: Icon,
    title,
    description,
    action
  }) {
    return /* @__PURE__ */ element("div", { className: "flex flex-col items-center rounded-2xl border border-dashed border-line bg-surface px-6 py-16 text-center" }, /* @__PURE__ */ element("span", { className: "grid h-14 w-14 place-items-center rounded-full bg-white text-brand-600 shadow-card" }, /* @__PURE__ */ element(Icon, { className: "h-6 w-6", "aria-hidden": "true" })), /* @__PURE__ */ element("h2", { className: "mt-5 text-lg font-semibold text-navy" }, title), /* @__PURE__ */ element("p", { className: "mt-1.5 max-w-sm text-sm text-muted" }, description), action && /* @__PURE__ */ element("div", { className: "mt-6" }, action));
  }

  // original/src/components/Modal.tsx
  var sizes = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" };
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var EASE = [0.23, 1, 0.32, 1];
  function Modal({ open, onClose, title, description, children, footer, size = "md" }) {
    const panelRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const titleId = useId();
    useEffect(() => {
      if (!open) return;
      const previous = document.activeElement;
      const overflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const timer = window.setTimeout(() => panelRef.current?.focus(), 20);
      function onKey(e) {
        if (e.key === "Escape") {
          onCloseRef.current();
          return;
        }
        if (e.key !== "Tab" || !panelRef.current) return;
        const nodes = Array.from(panelRef.current.querySelectorAll(FOCUSABLE));
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      document.addEventListener("keydown", onKey);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener("keydown", onKey);
        document.body.style.overflow = overflow;
        previous?.focus();
      };
    }, [open]);
    return /* @__PURE__ */ element(AnimatePresence, null, open && /* @__PURE__ */ element(
      motion.div,
      {
        className: "fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4",
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0.18 }
      },
      /* @__PURE__ */ element("div", { className: "absolute inset-0 bg-navy/50", onClick: onClose, "aria-hidden": "true" }),
      /* @__PURE__ */ element(
        motion.div,
        {
          ref: panelRef,
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": titleId,
          tabIndex: -1,
          className: `relative flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl focus:outline-none sm:rounded-2xl ${sizes[size]}`,
          initial: { opacity: 0, y: 16, scale: 0.98 },
          animate: { opacity: 1, y: 0, scale: 1 },
          exit: { opacity: 0, y: 10, scale: 0.98 },
          transition: { duration: 0.22, ease: EASE }
        },
        /* @__PURE__ */ element("div", { className: "flex items-start justify-between gap-4 border-b border-line px-5 py-4" }, /* @__PURE__ */ element("div", { className: "min-w-0" }, /* @__PURE__ */ element("h2", { id: titleId, className: "text-lg font-semibold text-navy" }, title), description && /* @__PURE__ */ element("p", { className: "mt-0.5 text-sm text-muted" }, description)), /* @__PURE__ */ element("button", { type: "button", onClick: onClose, className: "btn-ghost -mr-2 p-2", "aria-label": "Close dialog" }, /* @__PURE__ */ element(XIcon, { className: "h-5 w-5" }))),
        /* @__PURE__ */ element("div", { className: "flex-1 overflow-y-auto px-5 py-5" }, children),
        footer && /* @__PURE__ */ element("div", { className: "flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4" }, footer)
      )
    ));
  }

  // original/src/pages/Shop.tsx
  function Shop() {
    const f = useProductFilters();
    const [filtersOpen, setFiltersOpen] = useState(false);
    const filterProps = {
      filters: f.filters,
      brands: f.brands,
      activeCount: f.activeCount,
      priceError: f.priceError,
      toggleCategory: f.toggleCategory,
      toggleBrand: f.toggleBrand,
      update: f.update,
      reset: f.reset
    };
    return /* @__PURE__ */ element("div", { className: "container-page py-8 lg:py-12" }, /* @__PURE__ */ element("header", null, /* @__PURE__ */ element("h1", { className: "text-3xl font-bold tracking-tight sm:text-4xl" }, "Shop"), /* @__PURE__ */ element("p", { className: "mt-2 text-muted" }, "Laptops, desktop computers, monitors and accessories from trusted brands.")), /* @__PURE__ */ element("div", { className: "mt-8 grid gap-8 lg:grid-cols-[232px_1fr]" }, /* @__PURE__ */ element("aside", { className: "hidden lg:block", "aria-label": "Product filters" }, /* @__PURE__ */ element(ShopFilters, { ...filterProps })), /* @__PURE__ */ element("section", { "aria-labelledby": "results-heading" }, /* @__PURE__ */ element("div", { className: "flex flex-col gap-3 sm:flex-row sm:items-center" }, /* @__PURE__ */ element("div", { className: "relative flex-1" }, /* @__PURE__ */ element("label", { htmlFor: "product-search", className: "sr-only" }, "Search products"), /* @__PURE__ */ element(SearchIcon, { className: "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted", "aria-hidden": "true" }), /* @__PURE__ */ element(
      "input",
      {
        id: "product-search",
        type: "search",
        placeholder: "Search by name, brand or category",
        className: "input pl-9",
        value: f.filters.query,
        onChange: (e) => f.update("query", e.target.value)
      }
    )), /* @__PURE__ */ element("div", { className: "flex gap-3" }, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary flex-1 lg:hidden", onClick: () => setFiltersOpen(true) }, /* @__PURE__ */ element(SlidersHorizontalIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "Filters", f.activeCount > 0 ? ` (${f.activeCount})` : ""), /* @__PURE__ */ element("div", { className: "flex flex-1 items-center gap-2" }, /* @__PURE__ */ element("label", { htmlFor: "sort", className: "whitespace-nowrap text-sm text-muted" }, "Sort by"), /* @__PURE__ */ element(
      "select",
      {
        id: "sort",
        className: "input w-auto flex-1 py-2.5 pr-8",
        value: f.filters.sort,
        onChange: (e) => f.update("sort", e.target.value)
      },
      /* @__PURE__ */ element("option", { value: "newest" }, "Newest"),
      /* @__PURE__ */ element("option", { value: "price-asc" }, "Price: Low to high"),
      /* @__PURE__ */ element("option", { value: "price-desc" }, "Price: High to low")
    )))), /* @__PURE__ */ element("div", { className: "mt-5 flex flex-wrap items-center gap-2" }, /* @__PURE__ */ element("h2", { id: "results-heading", className: "mr-2 text-sm font-medium text-muted", "aria-live": "polite" }, f.results.length, " ", f.results.length === 1 ? "product" : "products"), f.filters.categories.map(
      (c) => /* @__PURE__ */ element("button", { key: c, type: "button", onClick: () => f.toggleCategory(c), className: "inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100", "aria-label": `Remove ${c} filter` }, c, " ", /* @__PURE__ */ element(XIcon, { className: "h-3 w-3", "aria-hidden": "true" }))
    ), f.filters.brands.map(
      (b) => /* @__PURE__ */ element("button", { key: b, type: "button", onClick: () => f.toggleBrand(b), className: "inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100", "aria-label": `Remove ${b} filter` }, b, " ", /* @__PURE__ */ element(XIcon, { className: "h-3 w-3", "aria-hidden": "true" }))
    )), /* @__PURE__ */ element("div", { className: "mt-5" }, f.results.length === 0 ? /* @__PURE__ */ element(
      EmptyState,
      {
        icon: SearchXIcon,
        title: "No products found",
        description: "Try a different search term or remove some filters to see more products.",
        action: /* @__PURE__ */ element("button", { type: "button", className: "btn-primary", onClick: f.reset }, "Clear search & filters")
      }
    ) : /* @__PURE__ */ element("div", { className: "grid gap-5 sm:grid-cols-2 xl:grid-cols-3" }, f.results.map(
      (p) => /* @__PURE__ */ element(ProductCard, { key: p.id, product: p })
    ))))), /* @__PURE__ */ element(
      Modal,
      {
        open: filtersOpen,
        onClose: () => setFiltersOpen(false),
        title: "Filter products",
        footer: /* @__PURE__ */ element("button", { type: "button", className: "btn-primary w-full", onClick: () => setFiltersOpen(false) }, "Show ", f.results.length, " ", f.results.length === 1 ? "product" : "products")
      },
      /* @__PURE__ */ element(ShopFilters, { ...filterProps })
    ));
  }

  // original/src/components/ProductGallery.tsx
  function ProductGallery({ images: images2, name }) {
    const [active, setActive] = useState(0);
    const current2 = images2[active] ?? images2[0];
    return /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("div", { className: "aspect-[4/3] overflow-hidden rounded-2xl border border-line bg-surface" }, /* @__PURE__ */ element("img", { src: current2, alt: `${name} \u2014 image ${active + 1} of ${images2.length}`, className: "h-full w-full object-cover" })), images2.length > 1 && /* @__PURE__ */ element("div", { className: "mt-3 flex gap-3", role: "group", "aria-label": "Product images" }, images2.map(
      (src, i) => /* @__PURE__ */ element(
        "button",
        {
          key: `${src}-${i}`,
          type: "button",
          onClick: () => setActive(i),
          "aria-label": `Show image ${i + 1}`,
          "aria-pressed": i === active,
          className: `h-20 w-24 overflow-hidden rounded-lg border-2 bg-surface transition-colors duration-150 ${i === active ? "border-brand-600" : "border-line hover:border-brand-200"}`
        },
        /* @__PURE__ */ element("img", { src, alt: "", className: "h-full w-full object-cover" })
      )
    )));
  }

  // original/src/components/QuantityStepper.tsx
  var buttonClass = "grid h-10 w-10 place-items-center text-navy transition-colors duration-150 hover:bg-brand-50 hover:text-brand-700 disabled:pointer-events-none disabled:opacity-35";
  function QuantityStepper({ value, max, min = 1, label, disabled = false, onChange }) {
    return /* @__PURE__ */ element("div", { className: "inline-flex items-center overflow-hidden rounded-lg border border-line bg-white", role: "group", "aria-label": label }, /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        className: buttonClass,
        onClick: () => onChange(value - 1),
        disabled: disabled || value <= min,
        "aria-label": "Decrease quantity"
      },
      /* @__PURE__ */ element(MinusIcon, { className: "h-4 w-4" })
    ), /* @__PURE__ */ element(
      "input",
      {
        type: "number",
        inputMode: "numeric",
        min,
        max,
        value,
        disabled,
        "aria-label": "Quantity",
        onChange: (e) => {
          const next = parseInt(e.target.value, 10);
          if (!Number.isNaN(next)) onChange(next);
        },
        className: "h-10 w-12 border-x border-line bg-white text-center text-sm font-semibold text-navy [appearance:textfield] focus:outline-none focus-visible:bg-brand-50 disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      }
    ), /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        className: buttonClass,
        onClick: () => onChange(value + 1),
        disabled: disabled || value >= max,
        "aria-label": "Increase quantity"
      },
      /* @__PURE__ */ element(PlusIcon, { className: "h-4 w-4" })
    ));
  }

  // original/src/pages/ProductDetails.tsx
  function ProductDetails() {
    const { id } = useParams();
    const { getProduct, offers, products } = useStore();
    const { addToCart, quantityInCart } = useCart();
    const [qty, setQty] = useState(1);
    const product = id ? getProduct(id) : void 0;
    useEffect(() => setQty(1), [id]);
    if (!product) {
      return /* @__PURE__ */ element("div", { className: "container-page py-16" }, /* @__PURE__ */ element(
        EmptyState,
        {
          icon: PackageXIcon,
          title: "Product not found",
          description: "This product may have been removed or the link is incorrect.",
          action: /* @__PURE__ */ element(Link, { to: "/shop", className: "btn-primary" }, "Back to shop")
        }
      ));
    }
    const offer = getBestOffer(product.id, offers);
    const price = getEffectivePrice(product, offers);
    const inCart = quantityInCart(product.id);
    const remaining = Math.max(0, product.stock - inCart);
    const outOfStock = product.stock <= 0;
    const related = products.filter((p) => p.category === product.category && p.id !== product.id).slice(0, 4);
    function handleAdd() {
      if (!product) return;
      if (addToCart(product.id, qty)) setQty(1);
    }
    return /* @__PURE__ */ element("div", { className: "container-page py-8 lg:py-12" }, /* @__PURE__ */ element("nav", { "aria-label": "Breadcrumb", className: "text-sm text-muted" }, /* @__PURE__ */ element("ol", { className: "flex flex-wrap items-center gap-1.5" }, /* @__PURE__ */ element("li", null, /* @__PURE__ */ element(Link, { to: "/", className: "rounded hover:text-brand-700" }, "Home")), /* @__PURE__ */ element("li", { "aria-hidden": "true" }, /* @__PURE__ */ element(ChevronRightIcon, { className: "h-3.5 w-3.5" })), /* @__PURE__ */ element("li", null, /* @__PURE__ */ element(Link, { to: `/shop?category=${encodeURIComponent(product.category)}`, className: "rounded hover:text-brand-700" }, product.category)), /* @__PURE__ */ element("li", { "aria-hidden": "true" }, /* @__PURE__ */ element(ChevronRightIcon, { className: "h-3.5 w-3.5" })), /* @__PURE__ */ element("li", { "aria-current": "page", className: "truncate font-medium text-navy" }, product.name))), /* @__PURE__ */ element("div", { className: "mt-6 grid gap-10 lg:grid-cols-2 lg:gap-14" }, /* @__PURE__ */ element(ProductGallery, { images: product.images, name: product.name }), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("p", { className: "text-sm font-medium text-muted" }, product.brand, " \xB7 ", product.category), /* @__PURE__ */ element("h1", { className: "mt-2 text-3xl font-bold leading-tight tracking-tight sm:text-4xl" }, product.name), /* @__PURE__ */ element("div", { className: "mt-5" }, /* @__PURE__ */ element(PriceTag, { price, originalPrice: offer ? product.price : void 0, size: "lg" }), offer && /* @__PURE__ */ element("p", { className: "mt-2 text-sm" }, /* @__PURE__ */ element("span", { className: "rounded bg-danger px-1.5 py-0.5 text-xs font-bold text-white" }, "\u2212", offer.discountPercent, "%"), /* @__PURE__ */ element("span", { className: "ml-2 font-medium text-navy" }, offer.title), /* @__PURE__ */ element("span", { className: "text-muted" }, " \xB7 ends ", formatDate(offer.endDate)))), /* @__PURE__ */ element("div", { className: "mt-4" }, /* @__PURE__ */ element(StockStatus, { stock: product.stock, showCount: true })), /* @__PURE__ */ element("p", { className: "mt-5 leading-relaxed text-muted" }, product.description), /* @__PURE__ */ element("div", { className: "mt-7 border-t border-line pt-6" }, outOfStock ? /* @__PURE__ */ element("p", { className: "rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger" }, "This product is currently out of stock. Check back soon or contact us to reserve one.") : /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("div", { className: "flex flex-wrap items-center gap-3" }, /* @__PURE__ */ element(
      QuantityStepper,
      {
        value: qty,
        max: Math.max(1, remaining),
        disabled: remaining === 0,
        label: "Quantity",
        onChange: (n) => setQty(Math.max(1, Math.min(n, Math.max(1, remaining))))
      }
    ), /* @__PURE__ */ element("button", { type: "button", className: "btn-primary flex-1 py-3 sm:flex-none sm:px-8", onClick: handleAdd, disabled: remaining === 0 }, /* @__PURE__ */ element(ShoppingCartIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "Add to Cart")), inCart > 0 && /* @__PURE__ */ element("p", { className: "mt-3 text-sm text-muted" }, inCart, " already in your ", /* @__PURE__ */ element(Link, { to: "/cart", className: "font-medium text-brand-700 hover:underline" }, "cart"), remaining === 0 ? " \u2014 that is all the stock we have." : "."))), /* @__PURE__ */ element("ul", { className: "mt-7 space-y-3 text-sm" }, /* @__PURE__ */ element("li", { className: "flex gap-3" }, /* @__PURE__ */ element(ShieldCheckIcon, { className: "mt-0.5 h-5 w-5 shrink-0 text-brand-600", "aria-hidden": "true" }), /* @__PURE__ */ element("span", null, /* @__PURE__ */ element("span", { className: "font-semibold" }, "Warranty: "), product.warranty)), /* @__PURE__ */ element("li", { className: "flex gap-3" }, /* @__PURE__ */ element(TruckIcon, { className: "mt-0.5 h-5 w-5 shrink-0 text-brand-600", "aria-hidden": "true" }), /* @__PURE__ */ element("span", null, "Island-wide delivery in 2\u20134 working days. Free on orders over ", formatLKR(FREE_DELIVERY_THRESHOLD), "."))))), /* @__PURE__ */ element("section", { className: "mt-14 max-w-3xl", "aria-labelledby": "specs-heading" }, /* @__PURE__ */ element("h2", { id: "specs-heading", className: "text-xl font-bold" }, "Specifications"), /* @__PURE__ */ element("dl", { className: "mt-4 divide-y divide-line border-y border-line" }, product.specs.map(
      (s) => /* @__PURE__ */ element("div", { key: s.label, className: "grid grid-cols-[minmax(120px,0.4fr)_1fr] gap-4 py-3 text-sm" }, /* @__PURE__ */ element("dt", { className: "text-muted" }, s.label), /* @__PURE__ */ element("dd", { className: "font-medium" }, s.value))
    ), /* @__PURE__ */ element("div", { className: "grid grid-cols-[minmax(120px,0.4fr)_1fr] gap-4 py-3 text-sm" }, /* @__PURE__ */ element("dt", { className: "text-muted" }, "Warranty"), /* @__PURE__ */ element("dd", { className: "font-medium" }, product.warranty)))), related.length > 0 && /* @__PURE__ */ element("section", { className: "mt-16", "aria-labelledby": "related-heading" }, /* @__PURE__ */ element("h2", { id: "related-heading", className: "text-xl font-bold" }, "More in ", product.category), /* @__PURE__ */ element("div", { className: "mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" }, related.map(
      (p) => /* @__PURE__ */ element(ProductCard, { key: p.id, product: p })
    ))));
  }

  // original/src/pages/Offers.tsx
  function Offers() {
    const { offers, products } = useStore();
    const live = offers.filter(isOfferLive);
    const upcoming = offers.filter((o) => getOfferState(o) === "Scheduled");
    return /* @__PURE__ */ element("div", { className: "container-page py-8 lg:py-12" }, /* @__PURE__ */ element("header", { className: "max-w-2xl" }, /* @__PURE__ */ element("h1", { className: "text-3xl font-bold tracking-tight sm:text-4xl" }, "Offers"), /* @__PURE__ */ element("p", { className: "mt-2 text-muted" }, "Current promotions on laptops, desktops, monitors and accessories. Discounted prices apply automatically in your cart while an offer is valid.")), live.length === 0 ? /* @__PURE__ */ element("div", { className: "mt-10" }, /* @__PURE__ */ element(
      EmptyState,
      {
        icon: TagIcon,
        title: "No offers running right now",
        description: "New promotions are added regularly \u2014 browse the full range in the meantime.",
        action: /* @__PURE__ */ element(Link, { to: "/shop", className: "btn-primary" }, "Go to shop")
      }
    )) : /* @__PURE__ */ element("div", { className: "mt-10 space-y-14" }, live.map((offer) => {
      const items = products.filter((p) => offer.productIds.includes(p.id));
      return /* @__PURE__ */ element("section", { key: offer.id, id: offer.id, className: "scroll-mt-24", "aria-labelledby": `${offer.id}-title` }, /* @__PURE__ */ element("div", { className: "flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between" }, /* @__PURE__ */ element("div", { className: "flex items-start gap-4" }, /* @__PURE__ */ element("span", { className: "grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-brand-600 text-center text-white" }, /* @__PURE__ */ element("span", { className: "text-xl font-extrabold leading-none" }, offer.discountPercent, "%", /* @__PURE__ */ element("span", { className: "block text-[11px] font-semibold" }, "OFF"))), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h2", { id: `${offer.id}-title`, className: "text-2xl font-bold" }, offer.title), /* @__PURE__ */ element("p", { className: "mt-1 max-w-xl text-muted" }, offer.description))), /* @__PURE__ */ element("p", { className: "inline-flex items-center gap-2 text-sm font-medium text-navy" }, /* @__PURE__ */ element(CalendarIcon, { className: "h-4 w-4 text-brand-600", "aria-hidden": "true" }), "Valid ", formatDate(offer.startDate), " \u2013 ", formatDate(offer.endDate))), items.length === 0 ? /* @__PURE__ */ element("p", { className: "mt-5 text-sm text-muted" }, "Products for this offer are being updated.") : /* @__PURE__ */ element("div", { className: "mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" }, items.map(
        (p) => /* @__PURE__ */ element(ProductCard, { key: p.id, product: p, showOfferValidity: true })
      )));
    })), upcoming.length > 0 && /* @__PURE__ */ element("section", { className: "mt-16 rounded-2xl bg-surface p-6 sm:p-8", "aria-labelledby": "upcoming-heading" }, /* @__PURE__ */ element("h2", { id: "upcoming-heading", className: "text-lg font-bold" }, "Coming soon"), /* @__PURE__ */ element("ul", { className: "mt-4 divide-y divide-line" }, upcoming.map(
      (o) => /* @__PURE__ */ element("li", { key: o.id, className: "flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between" }, /* @__PURE__ */ element("span", { className: "font-medium" }, o.title, " \u2014 ", o.discountPercent, "% off"), /* @__PURE__ */ element("span", { className: "text-sm text-muted" }, "Starts ", formatDate(o.startDate)))
    ))));
  }

  // original/src/pages/About.tsx
  function About() {
    const { shopInfo } = useStore();
    return /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("section", { className: "border-b border-line bg-surface" }, /* @__PURE__ */ element("div", { className: "container-page grid items-center gap-10 py-12 lg:grid-cols-2 lg:py-16" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h1", { className: "text-3xl font-bold tracking-tight sm:text-4xl" }, "About ", shopInfo.name), /* @__PURE__ */ element("p", { className: "mt-5 text-lg leading-relaxed text-muted" }, shopInfo.intro)), /* @__PURE__ */ element("img", { src: images.hero, alt: `Inside a ${shopInfo.name} workspace setup`, className: "aspect-[16/10] w-full rounded-2xl object-cover" }))), /* @__PURE__ */ element("div", { className: "container-page grid gap-12 py-14 lg:grid-cols-[1.3fr_1fr] lg:py-16" }, /* @__PURE__ */ element("div", { className: "space-y-10" }, /* @__PURE__ */ element("section", { "aria-labelledby": "mission-heading" }, /* @__PURE__ */ element("h2", { id: "mission-heading", className: "text-xl font-bold" }, "Our mission"), /* @__PURE__ */ element("p", { className: "mt-3 leading-relaxed text-muted" }, shopInfo.mission)), /* @__PURE__ */ element("section", { "aria-labelledby": "quality-heading" }, /* @__PURE__ */ element("h2", { id: "quality-heading", className: "text-xl font-bold" }, "Product quality & warranty support"), /* @__PURE__ */ element("p", { className: "mt-3 leading-relaxed text-muted" }, shopInfo.quality)), /* @__PURE__ */ element("section", { "aria-labelledby": "reasons-heading" }, /* @__PURE__ */ element("h2", { id: "reasons-heading", className: "text-xl font-bold" }, "Why choose ", shopInfo.name), /* @__PURE__ */ element("ul", { className: "mt-4 space-y-3" }, shopInfo.reasons.map(
      (r) => /* @__PURE__ */ element("li", { key: r, className: "flex gap-3" }, /* @__PURE__ */ element("span", { className: "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700" }, /* @__PURE__ */ element(CheckIcon, { className: "h-3.5 w-3.5", "aria-hidden": "true" })), /* @__PURE__ */ element("span", null, r))
    )))), /* @__PURE__ */ element("aside", { "aria-labelledby": "contact-heading", className: "h-fit rounded-2xl border border-line p-6 lg:sticky lg:top-24" }, /* @__PURE__ */ element("h2", { id: "contact-heading", className: "text-xl font-bold" }, "Visit or contact us"), /* @__PURE__ */ element("ul", { className: "mt-5 space-y-4 text-sm" }, /* @__PURE__ */ element("li", { className: "flex gap-3" }, /* @__PURE__ */ element(MapPinIcon, { className: "h-5 w-5 shrink-0 text-brand-600", "aria-hidden": "true" }), /* @__PURE__ */ element("span", null, shopInfo.address)), /* @__PURE__ */ element("li", { className: "flex gap-3" }, /* @__PURE__ */ element(PhoneIcon, { className: "h-5 w-5 shrink-0 text-brand-600", "aria-hidden": "true" }), /* @__PURE__ */ element("a", { href: `tel:${shopInfo.phone.replace(/\s/g, "")}`, className: "rounded font-medium hover:text-brand-700" }, shopInfo.phone)), /* @__PURE__ */ element("li", { className: "flex gap-3" }, /* @__PURE__ */ element(MailIcon, { className: "h-5 w-5 shrink-0 text-brand-600", "aria-hidden": "true" }), /* @__PURE__ */ element("a", { href: `mailto:${shopInfo.email}`, className: "rounded font-medium hover:text-brand-700" }, shopInfo.email)), /* @__PURE__ */ element("li", { className: "flex gap-3 border-t border-line pt-4" }, /* @__PURE__ */ element(ClockIcon, { className: "h-5 w-5 shrink-0 text-brand-600", "aria-hidden": "true" }), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("p", { className: "font-semibold" }, "Opening hours"), /* @__PURE__ */ element("p", { className: "mt-1 whitespace-pre-line leading-relaxed text-muted" }, shopInfo.hours)))))));
  }

  // original/src/components/cart/CartItemRow.tsx
  function CartItemRow({ line, onToggle, onQuantity, onRemove }) {
    const { product, quantity, selected, available, unitPrice, originalPrice, lineTotal, offer } = line;
    const checkboxId = `select-${product.id}`;
    return /* @__PURE__ */ element("li", { className: `flex gap-3 py-5 sm:gap-4 ${!available ? "opacity-80" : ""}` }, /* @__PURE__ */ element("div", { className: "flex items-start pt-9" }, /* @__PURE__ */ element(
      "input",
      {
        id: checkboxId,
        type: "checkbox",
        className: "checkbox h-5 w-5",
        checked: selected,
        disabled: !available,
        onChange: onToggle,
        "aria-label": `Select ${product.name} for checkout`
      }
    )), /* @__PURE__ */ element(Link, { to: `/product/${product.id}`, className: "h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-surface", tabIndex: -1, "aria-hidden": "true" }, /* @__PURE__ */ element("img", { src: product.images[0], alt: "", className: "h-full w-full object-cover" })), /* @__PURE__ */ element("div", { className: "flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:justify-between" }, /* @__PURE__ */ element("div", { className: "min-w-0" }, /* @__PURE__ */ element("p", { className: "text-xs text-muted" }, product.brand), /* @__PURE__ */ element(Link, { to: `/product/${product.id}`, className: "font-semibold leading-snug text-navy hover:text-brand-700" }, product.name), /* @__PURE__ */ element("p", { className: "mt-1 text-sm" }, /* @__PURE__ */ element("span", { className: "font-medium" }, formatLKR(unitPrice)), /* @__PURE__ */ element("span", { className: "text-muted" }, " each"), offer && /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("span", { className: "ml-2 text-xs text-muted line-through" }, formatLKR(originalPrice)), /* @__PURE__ */ element("span", { className: "ml-2 rounded bg-danger-soft px-1.5 py-0.5 text-xs font-semibold text-danger" }, "\u2212", offer.discountPercent, "%"))), !available && /* @__PURE__ */ element("p", { className: "mt-1.5 text-xs font-semibold text-danger" }, "Out of stock \u2014 can't be checked out right now."), available && quantity >= product.stock && /* @__PURE__ */ element("p", { className: "mt-1.5 text-xs font-medium text-warning" }, "Maximum available quantity (", product.stock, ")")), /* @__PURE__ */ element("div", { className: "flex items-center justify-between gap-6 sm:flex-col sm:items-end sm:justify-start" }, /* @__PURE__ */ element(
      QuantityStepper,
      {
        value: quantity,
        max: product.stock,
        onChange: onQuantity,
        disabled: !available,
        label: `Quantity for ${product.name}`
      }
    ), /* @__PURE__ */ element("p", { className: "text-right" }, /* @__PURE__ */ element("span", { className: "block text-xs text-muted" }, "Line total"), /* @__PURE__ */ element("span", { className: "font-semibold" }, formatLKR(lineTotal))))), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        onClick: onRemove,
        className: "btn-ghost p-2 text-muted hover:bg-danger-soft hover:text-danger",
        "aria-label": `Remove ${product.name} from cart`
      },
      /* @__PURE__ */ element(Trash2Icon, { className: "h-4 w-4" })
    )));
  }

  // original/src/components/OrderTotals.tsx
  function OrderTotals({ subtotal, discount, deliveryFee, total, units, showDeliveryHint = false }) {
    const payable = subtotal - discount;
    const remaining = FREE_DELIVERY_THRESHOLD - payable;
    return /* @__PURE__ */ element("dl", { className: "space-y-2.5 text-sm" }, /* @__PURE__ */ element("div", { className: "flex justify-between gap-4" }, /* @__PURE__ */ element("dt", { className: "text-muted" }, "Subtotal", units !== void 0 ? ` (${units} ${units === 1 ? "item" : "items"})` : ""), /* @__PURE__ */ element("dd", { className: "font-medium" }, formatLKR(subtotal))), discount > 0 && /* @__PURE__ */ element("div", { className: "flex justify-between gap-4" }, /* @__PURE__ */ element("dt", { className: "text-muted" }, "Offer discount"), /* @__PURE__ */ element("dd", { className: "font-medium text-success" }, "\u2212 ", formatLKR(discount))), /* @__PURE__ */ element("div", { className: "flex justify-between gap-4" }, /* @__PURE__ */ element("dt", { className: "text-muted" }, "Delivery"), /* @__PURE__ */ element("dd", { className: "font-medium" }, deliveryFee === 0 && payable > 0 ? "Free" : formatLKR(deliveryFee))), showDeliveryHint && payable > 0 && remaining > 0 && /* @__PURE__ */ element("p", { className: "rounded-md bg-brand-50 px-3 py-2 text-xs text-brand-800" }, "Add ", formatLKR(remaining), " more for free delivery."), /* @__PURE__ */ element("div", { className: "flex items-baseline justify-between gap-4 border-t border-line pt-3" }, /* @__PURE__ */ element("dt", { className: "font-semibold" }, "Total"), /* @__PURE__ */ element("dd", { className: "text-xl font-bold" }, formatLKR(total))));
  }

  // original/src/pages/Cart.tsx
  function Cart() {
    const { lines, selectedLines, selectedSummary, setQuantity, removeItem, toggleSelected, setAllSelected } = useCart();
    const navigate2 = useNavigate();
    const selectAllRef = useRef(null);
    const availableLines = lines.filter((l) => l.available);
    const allSelected = availableLines.length > 0 && availableLines.every((l) => l.selected);
    const someSelected = selectedLines.length > 0 && !allSelected;
    useEffect(() => {
      if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
    }, [someSelected]);
    if (lines.length === 0) {
      return /* @__PURE__ */ element("div", { className: "container-page py-12" }, /* @__PURE__ */ element("h1", { className: "text-3xl font-bold tracking-tight sm:text-4xl" }, "Your cart"), /* @__PURE__ */ element("div", { className: "mt-8" }, /* @__PURE__ */ element(
        EmptyState,
        {
          icon: ShoppingCartIcon,
          title: "Your cart is empty",
          description: "Browse laptops, desktops, monitors and accessories and add something you like.",
          action: /* @__PURE__ */ element(Link, { to: "/shop", className: "btn-primary" }, "Start shopping")
        }
      )));
    }
    const nothingSelected = selectedLines.length === 0;
    return /* @__PURE__ */ element("div", { className: "container-page py-8 lg:py-12" }, /* @__PURE__ */ element("h1", { className: "text-3xl font-bold tracking-tight sm:text-4xl" }, "Your cart"), /* @__PURE__ */ element("p", { className: "mt-2 text-muted" }, "Tick the items you want to buy now. Anything left unticked stays in your cart for later."), /* @__PURE__ */ element("div", { className: "mt-8 grid gap-10 lg:grid-cols-[1fr_360px]" }, /* @__PURE__ */ element("section", { "aria-labelledby": "cart-items-heading" }, /* @__PURE__ */ element("h2", { id: "cart-items-heading", className: "sr-only" }, "Cart items"), /* @__PURE__ */ element("div", { className: "flex items-center justify-between gap-4 rounded-lg bg-surface px-4 py-3" }, /* @__PURE__ */ element("label", { className: "flex cursor-pointer items-center gap-3 text-sm font-medium" }, /* @__PURE__ */ element(
      "input",
      {
        ref: selectAllRef,
        type: "checkbox",
        className: "checkbox h-5 w-5",
        checked: allSelected,
        disabled: availableLines.length === 0,
        onChange: () => setAllSelected(!allSelected)
      }
    ), allSelected ? "Deselect all" : "Select all", " (", availableLines.length, ")"), /* @__PURE__ */ element("span", { className: "text-sm text-muted" }, selectedLines.length, " of ", lines.length, " selected")), /* @__PURE__ */ element("ul", { className: "divide-y divide-line" }, lines.map(
      (line) => /* @__PURE__ */ element(
        CartItemRow,
        {
          key: line.product.id,
          line,
          onToggle: () => toggleSelected(line.product.id),
          onQuantity: (q) => setQuantity(line.product.id, q),
          onRemove: () => removeItem(line.product.id)
        }
      )
    )), /* @__PURE__ */ element(Link, { to: "/shop", className: "mt-4 inline-block rounded text-sm font-semibold text-brand-700 hover:underline" }, "\u2190 Continue shopping")), /* @__PURE__ */ element("aside", { "aria-labelledby": "summary-heading", className: "h-fit rounded-2xl border border-line p-6 shadow-card lg:sticky lg:top-24" }, /* @__PURE__ */ element("h2", { id: "summary-heading", className: "text-lg font-bold" }, "Checkout summary"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted", "aria-live": "polite" }, nothingSelected ? "No items selected" : `${selectedLines.length} ${selectedLines.length === 1 ? "product" : "products"} selected \xB7 ${selectedSummary.units} ${selectedSummary.units === 1 ? "unit" : "units"}`), /* @__PURE__ */ element("div", { className: "mt-5" }, /* @__PURE__ */ element(OrderTotals, { ...selectedSummary, showDeliveryHint: true })), /* @__PURE__ */ element("button", { type: "button", className: "btn-primary mt-6 w-full py-3", disabled: nothingSelected, onClick: () => navigate2("/checkout") }, "Checkout Selected Items"), nothingSelected && /* @__PURE__ */ element("p", { className: "mt-2 text-center text-xs text-muted" }, "Select at least one item to check out."))));
  }

  // original/src/utils/validation.ts
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function isValidEmail(value) {
    return EMAIL_RE.test(value.trim());
  }
  function isValidPhone(value) {
    const digits = value.replace(/[\s-]/g, "");
    return /^(\+94|0)\d{9}$/.test(digits);
  }
  function validateDelivery(d) {
    const errors = {};
    if (d.name.trim().length < 2) errors.name = "Please enter your full name.";
    if (!d.email.trim()) errors.email = "Email address is required.";
    else if (!isValidEmail(d.email)) errors.email = "Enter a valid email address, e.g. name@example.com.";
    if (!d.phone.trim()) errors.phone = "Phone number is required.";
    else if (!isValidPhone(d.phone)) errors.phone = "Enter a valid Sri Lankan number, e.g. 077 123 4567.";
    if (d.address.trim().length < 5) errors.address = "Please enter your delivery address.";
    if (d.city.trim().length < 2) errors.city = "Please enter your city.";
    if (d.notes.length > 300) errors.notes = "Notes must be 300 characters or fewer.";
    return errors;
  }
  function digitsOnly(value) {
    return value.replace(/\D/g, "");
  }
  function luhnCheck(number) {
    const digits = digitsOnly(number);
    let sum = 0;
    let double = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = Number(digits[i]);
      if (double) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      double = !double;
    }
    return digits.length > 0 && sum % 10 === 0;
  }
  function formatCardNumber(value) {
    return digitsOnly(value).slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
  }
  function formatExpiry(value) {
    const digits = digitsOnly(value).slice(0, 4);
    return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  }
  function validateCard(card, now = /* @__PURE__ */ new Date()) {
    const errors = {};
    if (card.holder.trim().length < 2) errors.holder = "Enter the name shown on the card.";
    const number = digitsOnly(card.number);
    if (number.length < 13 || number.length > 19) errors.number = "Card number must be 13\u201319 digits.";
    else if (!luhnCheck(number)) errors.number = "This card number is not valid.";
    const match = /^(\d{2})\/(\d{2})$/.exec(card.expiry);
    if (!match) errors.expiry = "Use MM/YY format.";
    else {
      const month = Number(match[1]);
      const year = 2e3 + Number(match[2]);
      if (month < 1 || month > 12) errors.expiry = "Month must be between 01 and 12.";
      else if (new Date(year, month, 0, 23, 59, 59) < now) errors.expiry = "This card has expired.";
    }
    if (!/^\d{3,4}$/.test(card.cvc)) errors.cvc = "CVC must be 3 or 4 digits.";
    return errors;
  }
  function hasErrors(errors) {
    return Object.values(errors).some(Boolean);
  }

  // original/src/utils/payment.ts
  var DEMO_CARDS = [
    { number: "4242 4242 4242 4242", outcome: "Payment succeeds" },
    { number: "4000 0000 0000 0002", outcome: "Card declined" },
    { number: "4000 0000 0000 9995", outcome: "Insufficient funds" }
  ];
  var DECLINES = {
    "4000000000000002": "Your card was declined by the issuing bank (demo). Try another card or choose Cash on Delivery.",
    "4000000000009995": "Payment failed due to insufficient funds (demo). Try another card or choose Cash on Delivery."
  };
  function wait(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }
  function demoTransactionId() {
    return `DEMO-TXN-${Date.now().toString(36).toUpperCase()}`;
  }
  async function processPayment(request) {
    await wait(request.method === "card" ? 1400 : 600);
    if (request.method === "cod") {
      return { success: true, status: "Pending", transactionId: null, message: "Pay in cash when your order is delivered." };
    }
    const number = digitsOnly(request.card?.number ?? "");
    const decline = DECLINES[number];
    if (decline) {
      return { success: false, status: "Failed", transactionId: null, message: decline };
    }
    return { success: true, status: "Paid", transactionId: demoTransactionId(), message: "Payment approved (demo)." };
  }

  // original/src/hooks/useCheckout.ts
  var checkoutStepOrder = ["items", "delivery", "payment", "review"];
  var emptyDelivery = { name: "", email: "", phone: "", address: "", city: "", notes: "" };
  var emptyCard = { holder: "", number: "", expiry: "", cvc: "" };
  function focusFirstError(prefix, errors) {
    const key = Object.keys(errors).find((k) => errors[k]);
    if (key) window.setTimeout(() => document.getElementById(`${prefix}-${key}`)?.focus(), 0);
  }
  function useCheckout() {
    const { selectedLines, selectedSummary, removeItems, lines } = useCart();
    const { placeOrder } = useStore();
    const navigate2 = useNavigate();
    const [step, setStep] = useState("items");
    const [delivery, setDelivery] = useState(emptyDelivery);
    const [deliveryErrors, setDeliveryErrors] = useState({});
    const [method, setMethod] = useState("card");
    const [card, setCard] = useState(emptyCard);
    const [cardErrors, setCardErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [paymentError, setPaymentError] = useState(null);
    const submittingRef = useRef(false);
    const completedRef = useRef(false);
    useEffect(() => {
      if (!completedRef.current && selectedLines.length === 0) {
        toast.info("Select at least one cart item to check out.");
        navigate2("/cart", { replace: true });
      }
    }, [selectedLines.length, navigate2]);
    function goTo(next) {
      setStep(next);
      setPaymentError(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    function updateDelivery(field, value) {
      setDelivery((d) => ({ ...d, [field]: value }));
      if (deliveryErrors[field]) setDeliveryErrors((e) => ({ ...e, [field]: void 0 }));
    }
    function submitDelivery() {
      const errors = validateDelivery(delivery);
      setDeliveryErrors(errors);
      if (hasErrors(errors)) {
        focusFirstError("delivery", errors);
        return;
      }
      goTo("payment");
    }
    function updateCard(field, value) {
      let next = value;
      if (field === "number") next = formatCardNumber(value);
      if (field === "expiry") next = formatExpiry(value);
      if (field === "cvc") next = digitsOnly(value).slice(0, 4);
      setCard((c) => ({ ...c, [field]: next }));
      if (cardErrors[field]) setCardErrors((e) => ({ ...e, [field]: void 0 }));
    }
    function changeMethod(next) {
      setMethod(next);
      setPaymentError(null);
      if (next === "cod") {
        setCard(emptyCard);
        setCardErrors({});
      }
    }
    function submitPayment() {
      if (method === "card") {
        const errors = validateCard(card);
        setCardErrors(errors);
        if (hasErrors(errors)) {
          focusFirstError("card", errors);
          return;
        }
      }
      goTo("review");
    }
    async function confirmOrder() {
      if (submittingRef.current || completedRef.current) return;
      const overStock = selectedLines.find((l) => l.quantity > l.product.stock);
      if (overStock) {
        setPaymentError(`Only ${overStock.product.stock} of "${overStock.product.name}" left. Please update your cart.`);
        return;
      }
      submittingRef.current = true;
      setIsSubmitting(true);
      setPaymentError(null);
      const snapshot = selectedLines;
      const summary = selectedSummary;
      try {
        const result = await processPayment({ amount: summary.total, method, card: method === "card" ? card : void 0 });
        if (!result.success) {
          setPaymentError(result.message);
          toast.error("Payment failed", { description: "No money was taken. You can try again." });
          return;
        }
        const order = {
          ref: generateOrderRef(),
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          items: snapshot.map((l) => ({
            productId: l.product.id,
            name: l.product.name,
            image: l.product.images[0],
            unitPrice: l.unitPrice,
            originalPrice: l.originalPrice,
            quantity: l.quantity
          })),
          delivery: {
            name: delivery.name.trim(),
            email: delivery.email.trim(),
            phone: delivery.phone.trim(),
            address: delivery.address.trim(),
            city: delivery.city.trim(),
            notes: delivery.notes.trim()
          },
          paymentMethod: method,
          paymentStatus: result.status,
          status: method === "card" ? "Confirmed" : "Pending",
          subtotal: summary.subtotal,
          discount: summary.discount,
          deliveryFee: summary.deliveryFee,
          total: summary.total,
          transactionId: result.transactionId
        };
        completedRef.current = true;
        placeOrder(order);
        removeItems(snapshot.map((l) => l.product.id));
        setCard(emptyCard);
        toast.success("Order placed successfully", { description: `Reference ${order.ref}` });
        navigate2(`/order/${order.ref}`, { replace: true });
      } finally {
        if (!completedRef.current) {
          submittingRef.current = false;
          setIsSubmitting(false);
        }
      }
    }
    return {
      step,
      stepIndex: checkoutStepOrder.indexOf(step),
      goTo,
      lines: selectedLines,
      unselectedCount: lines.length - selectedLines.length,
      summary: selectedSummary,
      delivery,
      deliveryErrors,
      updateDelivery,
      submitDelivery,
      method,
      changeMethod,
      card,
      cardErrors,
      updateCard,
      submitPayment,
      cardLast4: method === "card" ? digitsOnly(card.number).slice(-4) : null,
      isSubmitting,
      paymentError,
      confirmOrder
    };
  }

  // original/src/components/checkout/CheckoutSteps.tsx
  var steps = ["Selected Items", "Delivery Details", "Payment Method", "Review Order", "Confirmation"];
  function CheckoutSteps({ current: current2 }) {
    return /* @__PURE__ */ element("nav", { "aria-label": "Checkout progress" }, /* @__PURE__ */ element("ol", { className: "flex items-center gap-2" }, steps.map((label, i) => {
      const done = i < current2 || current2 === steps.length - 1 && i === current2;
      const active = i === current2;
      return /* @__PURE__ */ element("li", { key: label, className: "flex flex-1 items-center gap-2 last:flex-none", "aria-current": active ? "step" : void 0 }, /* @__PURE__ */ element(
        "span",
        {
          className: `grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${done ? "bg-brand-600 text-white" : active ? "border-2 border-brand-600 text-brand-700" : "border border-line text-muted"}`
        },
        done ? /* @__PURE__ */ element(CheckIcon, { className: "h-4 w-4", "aria-hidden": "true" }) : i + 1
      ), /* @__PURE__ */ element(
        "span",
        {
          className: `whitespace-nowrap text-sm ${active ? "font-semibold text-navy" : "hidden text-muted lg:inline"}`
        },
        label,
        done && /* @__PURE__ */ element("span", { className: "sr-only" }, " (completed)")
      ), i < steps.length - 1 && /* @__PURE__ */ element("span", { className: `h-px min-w-[12px] flex-1 ${i < current2 ? "bg-brand-600" : "bg-line"}`, "aria-hidden": "true" }));
    })));
  }

  // original/src/components/checkout/SelectedItemsStep.tsx
  function SelectedItemsStep({ lines, unselectedCount, onContinue }) {
    return /* @__PURE__ */ element("section", { "aria-labelledby": "items-step-heading" }, /* @__PURE__ */ element("h2", { id: "items-step-heading", className: "text-xl font-bold" }, "Selected items"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "Only these items will be purchased.", unselectedCount > 0 && ` ${unselectedCount} other ${unselectedCount === 1 ? "item stays" : "items stay"} in your cart.`), /* @__PURE__ */ element("ul", { className: "mt-5 divide-y divide-line border-y border-line" }, lines.map(
      (l) => /* @__PURE__ */ element("li", { key: l.product.id, className: "flex items-center gap-4 py-4" }, /* @__PURE__ */ element("img", { src: l.product.images[0], alt: "", className: "h-16 w-16 shrink-0 rounded-lg border border-line bg-surface object-cover" }), /* @__PURE__ */ element("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ element("p", { className: "font-medium leading-snug" }, l.product.name), /* @__PURE__ */ element("p", { className: "text-sm text-muted" }, l.quantity, " \xD7 ", formatLKR(l.unitPrice), l.offer && /* @__PURE__ */ element("span", { className: "ml-2 text-xs font-semibold text-danger" }, "\u2212", l.offer.discountPercent, "%"))), /* @__PURE__ */ element("p", { className: "font-semibold" }, formatLKR(l.lineTotal)))
    )), /* @__PURE__ */ element("div", { className: "mt-6 flex flex-wrap items-center justify-between gap-3" }, /* @__PURE__ */ element(Link, { to: "/cart", className: "rounded text-sm font-semibold text-brand-700 hover:underline" }, "\u2190 Change selection in cart"), /* @__PURE__ */ element("button", { type: "button", className: "btn-primary px-6", onClick: onContinue }, "Continue to delivery")));
  }

  // original/src/components/form/TextField.tsx
  function TextField({ id, label, error, hint, optional, wrapperClassName, ...rest }) {
    const describedBy = [hint && !error ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || void 0;
    return /* @__PURE__ */ element("div", { className: wrapperClassName }, /* @__PURE__ */ element("label", { htmlFor: id, className: "label" }, label, optional && /* @__PURE__ */ element("span", { className: "font-normal text-muted" }, " (optional)")), /* @__PURE__ */ element("input", { id, className: "input", "aria-invalid": !!error, "aria-describedby": describedBy, ...rest }), hint && !error && /* @__PURE__ */ element("p", { id: `${id}-hint`, className: "mt-1 text-xs text-muted" }, hint), error && /* @__PURE__ */ element("p", { id: `${id}-error`, className: "field-error" }, error));
  }

  // original/src/components/form/TextAreaField.tsx
  function TextAreaField({ id, label, error, hint, optional, wrapperClassName, rows = 3, ...rest }) {
    const describedBy = [hint && !error ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || void 0;
    return /* @__PURE__ */ element("div", { className: wrapperClassName }, /* @__PURE__ */ element("label", { htmlFor: id, className: "label" }, label, optional && /* @__PURE__ */ element("span", { className: "font-normal text-muted" }, " (optional)")), /* @__PURE__ */ element("textarea", { id, rows, className: "input resize-y", "aria-invalid": !!error, "aria-describedby": describedBy, ...rest }), hint && !error && /* @__PURE__ */ element("p", { id: `${id}-hint`, className: "mt-1 text-xs text-muted" }, hint), error && /* @__PURE__ */ element("p", { id: `${id}-error`, className: "field-error" }, error));
  }

  // original/src/components/checkout/DeliveryForm.tsx
  function DeliveryForm({ values, errors, onChange, onBack, onSubmit }) {
    return /* @__PURE__ */ element(
      "form",
      {
        noValidate: true,
        "aria-labelledby": "delivery-heading",
        onSubmit: (e) => {
          e.preventDefault();
          onSubmit();
        }
      },
      /* @__PURE__ */ element("h2", { id: "delivery-heading", className: "text-xl font-bold" }, "Delivery details"),
      /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "We deliver island-wide within 2\u20134 working days."),
      /* @__PURE__ */ element("div", { className: "mt-6 grid gap-5 sm:grid-cols-2" }, /* @__PURE__ */ element(TextField, { id: "delivery-name", label: "Full name", autoComplete: "name", value: values.name, error: errors.name, onChange: (e) => onChange("name", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(TextField, { id: "delivery-email", type: "email", label: "Email address", autoComplete: "email", value: values.email, error: errors.email, onChange: (e) => onChange("email", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "delivery-phone", type: "tel", label: "Phone number", autoComplete: "tel", placeholder: "077 123 4567", value: values.phone, error: errors.phone, onChange: (e) => onChange("phone", e.target.value) }), /* @__PURE__ */ element(TextAreaField, { id: "delivery-address", label: "Delivery address", autoComplete: "street-address", rows: 2, value: values.address, error: errors.address, onChange: (e) => onChange("address", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(TextField, { id: "delivery-city", label: "City", autoComplete: "address-level2", value: values.city, error: errors.city, onChange: (e) => onChange("city", e.target.value) }), /* @__PURE__ */ element(
        TextAreaField,
        {
          id: "delivery-notes",
          label: "Order notes",
          optional: true,
          rows: 2,
          placeholder: "e.g. Call before delivery",
          value: values.notes,
          error: errors.notes,
          onChange: (e) => onChange("notes", e.target.value),
          wrapperClassName: "sm:col-span-2"
        }
      )),
      /* @__PURE__ */ element("div", { className: "mt-8 flex flex-wrap justify-between gap-3" }, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary", onClick: onBack }, "Back"), /* @__PURE__ */ element("button", { type: "submit", className: "btn-primary px-6" }, "Continue to payment"))
    );
  }

  // original/src/components/checkout/PaymentStep.tsx
  var options = [
    { id: "card", label: "Credit/Debit Card", description: "Visa, Mastercard, Amex", icon: CreditCardIcon },
    { id: "cod", label: "Cash on Delivery", description: "Pay when your order arrives", icon: BanknoteIcon }
  ];
  function PaymentStep({ method, onMethodChange, card, cardErrors, onCardChange, total, onBack, onSubmit }) {
    return /* @__PURE__ */ element(
      "form",
      {
        noValidate: true,
        onSubmit: (e) => {
          e.preventDefault();
          onSubmit();
        }
      },
      /* @__PURE__ */ element("fieldset", null, /* @__PURE__ */ element("legend", { className: "text-xl font-bold" }, "Payment method"), /* @__PURE__ */ element("div", { className: "mt-5 grid gap-3 sm:grid-cols-2" }, options.map((o) => {
        const selected = method === o.id;
        return /* @__PURE__ */ element(
          "label",
          {
            key: o.id,
            className: `flex cursor-pointer gap-3 rounded-xl border-2 p-4 transition-colors duration-150 focus-within:ring-2 focus-within:ring-brand-600/30 ${selected ? "border-brand-600 bg-brand-50" : "border-line hover:border-brand-200"}`
          },
          /* @__PURE__ */ element("input", { type: "radio", name: "payment-method", value: o.id, checked: selected, onChange: () => onMethodChange(o.id), className: "mt-1 h-4 w-4 accent-brand-600" }),
          /* @__PURE__ */ element("span", null, /* @__PURE__ */ element("span", { className: "flex items-center gap-2 font-semibold" }, /* @__PURE__ */ element(o.icon, { className: "h-4 w-4 text-brand-600", "aria-hidden": "true" }), o.label), /* @__PURE__ */ element("span", { className: "mt-0.5 block text-sm text-muted" }, o.description))
        );
      }))),
      method === "card" ? /* @__PURE__ */ element("div", { className: "mt-7" }, /* @__PURE__ */ element("div", { className: "flex gap-3 rounded-lg border border-amber-200 bg-warning-soft p-4 text-sm text-navy", role: "note" }, /* @__PURE__ */ element(FlaskConicalIcon, { className: "h-5 w-5 shrink-0 text-warning", "aria-hidden": "true" }), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("p", { className: "font-semibold" }, "Demo payment \u2014 no real charge is made"), /* @__PURE__ */ element("p", { className: "mt-1 text-muted" }, "Card details are checked in your browser only and are never saved. Use any future expiry date and any 3-digit CVC."), /* @__PURE__ */ element("ul", { className: "mt-2 flex flex-wrap gap-2" }, DEMO_CARDS.map(
        (c) => /* @__PURE__ */ element("li", { key: c.number }, /* @__PURE__ */ element(
          "button",
          {
            type: "button",
            onClick: () => onCardChange("number", c.number),
            className: "rounded-md border border-amber-200 bg-white px-2 py-1 text-xs font-medium transition-colors duration-150 hover:border-brand-200 hover:text-brand-700"
          },
          /* @__PURE__ */ element("span", { className: "font-mono" }, c.number),
          " \xB7 ",
          c.outcome
        ))
      )))), /* @__PURE__ */ element("div", { className: "mt-6 grid gap-5 sm:grid-cols-2" }, /* @__PURE__ */ element(TextField, { id: "card-holder", label: "Name on card", autoComplete: "off", value: card.holder, error: cardErrors.holder, onChange: (e) => onCardChange("holder", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(
        TextField,
        {
          id: "card-number",
          label: "Card number",
          inputMode: "numeric",
          autoComplete: "off",
          placeholder: "1234 5678 9012 3456",
          value: card.number,
          error: cardErrors.number,
          onChange: (e) => onCardChange("number", e.target.value),
          wrapperClassName: "sm:col-span-2"
        }
      ), /* @__PURE__ */ element(TextField, { id: "card-expiry", label: "Expiry (MM/YY)", inputMode: "numeric", autoComplete: "off", placeholder: "MM/YY", value: card.expiry, error: cardErrors.expiry, onChange: (e) => onCardChange("expiry", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "card-cvc", label: "CVC", inputMode: "numeric", autoComplete: "off", placeholder: "123", value: card.cvc, error: cardErrors.cvc, onChange: (e) => onCardChange("cvc", e.target.value) }))) : /* @__PURE__ */ element("div", { className: "mt-7 rounded-lg bg-surface p-4 text-sm" }, /* @__PURE__ */ element("p", { className: "font-semibold" }, "Pay ", formatLKR(total), " in cash on delivery"), /* @__PURE__ */ element("p", { className: "mt-1 text-muted" }, "Our courier will collect payment when your order arrives. Please keep the exact amount ready if possible.")),
      /* @__PURE__ */ element("div", { className: "mt-8 flex flex-wrap justify-between gap-3" }, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary", onClick: onBack }, "Back"), /* @__PURE__ */ element("button", { type: "submit", className: "btn-primary px-6" }, "Review order"))
    );
  }

  // original/src/utils/status.ts
  function orderStatusTone(status) {
    switch (status) {
      case "Pending":
        return "warning";
      case "Confirmed":
      case "Processing":
      case "Shipped":
        return "info";
      case "Delivered":
        return "success";
      case "Cancelled":
        return "danger";
    }
  }
  function paymentStatusTone(status) {
    switch (status) {
      case "Paid":
        return "success";
      case "Pending":
        return "warning";
      case "Failed":
        return "danger";
      case "Refunded":
        return "neutral";
    }
  }
  function offerStateTone(state) {
    switch (state) {
      case "Live":
        return "success";
      case "Scheduled":
        return "info";
      case "Expired":
        return "neutral";
      case "Inactive":
        return "neutral";
    }
  }
  function paymentMethodLabel(method) {
    return method === "card" ? "Credit/Debit Card" : "Cash on Delivery";
  }

  // original/src/components/checkout/ReviewStep.tsx
  function SectionHeader({ title, onEdit }) {
    return /* @__PURE__ */ element("div", { className: "flex items-center justify-between" }, /* @__PURE__ */ element("h3", { className: "font-semibold" }, title), /* @__PURE__ */ element("button", { type: "button", onClick: onEdit, className: "rounded text-sm font-medium text-brand-700 hover:underline" }, "Edit"));
  }
  function ReviewStep({ lines, delivery, method, cardLast4, summary, error, isSubmitting, onEdit, onConfirm }) {
    return /* @__PURE__ */ element("section", { "aria-labelledby": "review-heading" }, /* @__PURE__ */ element("h2", { id: "review-heading", className: "text-xl font-bold" }, "Review your order"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "Check everything below before you confirm."), /* @__PURE__ */ element("div", { className: "mt-6 divide-y divide-line rounded-xl border border-line" }, /* @__PURE__ */ element("div", { className: "p-5" }, /* @__PURE__ */ element(SectionHeader, { title: `Items (${summary.units})`, onEdit: () => onEdit("items") }), /* @__PURE__ */ element("ul", { className: "mt-3 space-y-3" }, lines.map(
      (l) => /* @__PURE__ */ element("li", { key: l.product.id, className: "flex items-center gap-3 text-sm" }, /* @__PURE__ */ element("img", { src: l.product.images[0], alt: "", className: "h-12 w-12 rounded-md border border-line object-cover" }), /* @__PURE__ */ element("span", { className: "min-w-0 flex-1" }, /* @__PURE__ */ element("span", { className: "block font-medium" }, l.product.name), /* @__PURE__ */ element("span", { className: "text-muted" }, l.quantity, " \xD7 ", formatLKR(l.unitPrice))), /* @__PURE__ */ element("span", { className: "font-semibold" }, formatLKR(l.lineTotal)))
    ))), /* @__PURE__ */ element("div", { className: "grid gap-6 p-5 sm:grid-cols-2" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element(SectionHeader, { title: "Delivery to", onEdit: () => onEdit("delivery") }), /* @__PURE__ */ element("address", { className: "mt-2 text-sm not-italic leading-relaxed text-muted" }, /* @__PURE__ */ element("span", { className: "font-medium text-navy" }, delivery.name), /* @__PURE__ */ element("br", null), delivery.address, ", ", delivery.city, /* @__PURE__ */ element("br", null), delivery.phone, " \xB7 ", delivery.email), delivery.notes && /* @__PURE__ */ element("p", { className: "mt-2 text-sm text-muted" }, /* @__PURE__ */ element("span", { className: "font-medium text-navy" }, "Notes:"), " ", delivery.notes)), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element(SectionHeader, { title: "Payment", onEdit: () => onEdit("payment") }), /* @__PURE__ */ element("p", { className: "mt-2 text-sm text-muted" }, paymentMethodLabel(method), method === "card" && cardLast4 && ` ending \u2022\u2022\u2022\u2022 ${cardLast4} (demo)`))), /* @__PURE__ */ element("div", { className: "p-5" }, /* @__PURE__ */ element(OrderTotals, { ...summary }))), error && /* @__PURE__ */ element("div", { className: "mt-5 flex gap-3 rounded-lg border border-red-200 bg-danger-soft p-4 text-sm text-danger", role: "alert" }, /* @__PURE__ */ element(AlertCircleIcon, { className: "h-5 w-5 shrink-0", "aria-hidden": "true" }), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("p", { className: "font-semibold" }, "Payment unsuccessful"), /* @__PURE__ */ element("p", { className: "mt-0.5" }, error), /* @__PURE__ */ element("button", { type: "button", onClick: () => onEdit("payment"), className: "mt-2 rounded font-semibold underline" }, "Change payment method"))), /* @__PURE__ */ element("div", { className: "mt-8 flex flex-wrap items-center justify-between gap-3" }, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary", onClick: () => onEdit("payment"), disabled: isSubmitting }, "Back"), /* @__PURE__ */ element("button", { type: "button", className: "btn-primary px-6 py-3", onClick: onConfirm, disabled: isSubmitting, "aria-busy": isSubmitting }, isSubmitting ? /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element(Loader2Icon, { className: "h-4 w-4 animate-spin", "aria-hidden": "true" }), method === "card" ? "Processing payment\u2026" : "Placing order\u2026") : /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element(LockIcon, { className: "h-4 w-4", "aria-hidden": "true" }), method === "card" ? `Pay ${formatLKR(summary.total)}` : `Confirm order \xB7 ${formatLKR(summary.total)}`))));
  }

  // original/src/pages/Checkout.tsx
  function Checkout() {
    const c = useCheckout();
    const navigate2 = useNavigate();
    if (c.lines.length === 0) return null;
    return /* @__PURE__ */ element("div", { className: "container-page py-8 lg:py-12" }, /* @__PURE__ */ element("h1", { className: "text-3xl font-bold tracking-tight sm:text-4xl" }, "Checkout"), /* @__PURE__ */ element("div", { className: "mt-6" }, /* @__PURE__ */ element(CheckoutSteps, { current: c.stepIndex })), /* @__PURE__ */ element("div", { className: "mt-10 grid gap-10 lg:grid-cols-[1fr_340px]" }, /* @__PURE__ */ element("div", null, c.step === "items" && /* @__PURE__ */ element(SelectedItemsStep, { lines: c.lines, unselectedCount: c.unselectedCount, onContinue: () => c.goTo("delivery") }), c.step === "delivery" && /* @__PURE__ */ element(
      DeliveryForm,
      {
        values: c.delivery,
        errors: c.deliveryErrors,
        onChange: c.updateDelivery,
        onBack: () => c.goTo("items"),
        onSubmit: c.submitDelivery
      }
    ), c.step === "payment" && /* @__PURE__ */ element(
      PaymentStep,
      {
        method: c.method,
        onMethodChange: c.changeMethod,
        card: c.card,
        cardErrors: c.cardErrors,
        onCardChange: c.updateCard,
        total: c.summary.total,
        onBack: () => c.goTo("delivery"),
        onSubmit: c.submitPayment
      }
    ), c.step === "review" && /* @__PURE__ */ element(
      ReviewStep,
      {
        lines: c.lines,
        delivery: c.delivery,
        method: c.method,
        cardLast4: c.cardLast4,
        summary: c.summary,
        error: c.paymentError,
        isSubmitting: c.isSubmitting,
        onEdit: (s) => s === "items" ? navigate2("/cart") : c.goTo(s),
        onConfirm: c.confirmOrder
      }
    )), /* @__PURE__ */ element("aside", { "aria-labelledby": "checkout-summary-heading", className: "h-fit rounded-2xl bg-surface p-6 lg:sticky lg:top-24" }, /* @__PURE__ */ element("h2", { id: "checkout-summary-heading", className: "font-bold" }, "Order summary"), /* @__PURE__ */ element("ul", { className: "mt-4 space-y-3" }, c.lines.map(
      (l) => /* @__PURE__ */ element("li", { key: l.product.id, className: "flex items-center gap-3 text-sm" }, /* @__PURE__ */ element("span", { className: "relative" }, /* @__PURE__ */ element("img", { src: l.product.images[0], alt: "", className: "h-12 w-12 rounded-md border border-line bg-white object-cover" }), /* @__PURE__ */ element("span", { className: "absolute -right-1.5 -top-1.5 grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-navy px-1 text-[11px] font-bold text-white" }, l.quantity)), /* @__PURE__ */ element("span", { className: "line-clamp-2 min-w-0 flex-1" }, l.product.name), /* @__PURE__ */ element("span", { className: "font-medium" }, formatLKR(l.lineTotal)))
    )), /* @__PURE__ */ element("div", { className: "mt-5 border-t border-line pt-5" }, /* @__PURE__ */ element(OrderTotals, { ...c.summary })))));
  }

  // original/src/components/StatusPill.tsx
  var tones = {
    neutral: "bg-surface text-muted ring-line",
    info: "bg-brand-50 text-brand-700 ring-brand-100",
    success: "bg-success-soft text-success ring-emerald-100",
    warning: "bg-warning-soft text-warning ring-amber-100",
    danger: "bg-danger-soft text-danger ring-red-100"
  };
  function StatusPill({ tone, children }) {
    return /* @__PURE__ */ element(
      "span",
      {
        className: `inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${tones[tone]}`
      },
      children
    );
  }

  // original/src/pages/OrderConfirmation.tsx
  function OrderConfirmation() {
    const { ref } = useParams();
    const { orders } = useStore();
    const { lines } = useCart();
    const order = orders.find((o) => o.ref === ref);
    if (!order) {
      return /* @__PURE__ */ element("div", { className: "container-page py-16" }, /* @__PURE__ */ element(
        EmptyState,
        {
          icon: FileSearchIcon,
          title: "Order not found",
          description: "We couldn't find an order with that reference on this device.",
          action: /* @__PURE__ */ element(Link, { to: "/shop", className: "btn-primary" }, "Continue shopping")
        }
      ));
    }
    const firstName = order.delivery.name.split(" ")[0];
    return /* @__PURE__ */ element("div", { className: "container-page py-8 lg:py-12" }, /* @__PURE__ */ element(CheckoutSteps, { current: 4 }), /* @__PURE__ */ element("div", { className: "mx-auto mt-10 max-w-3xl" }, /* @__PURE__ */ element("div", { className: "text-center" }, /* @__PURE__ */ element(CheckCircle2Icon, { className: "mx-auto h-14 w-14 text-success", "aria-hidden": "true" }), /* @__PURE__ */ element("h1", { className: "mt-4 text-3xl font-bold tracking-tight" }, "Thank you, ", firstName, "!"), /* @__PURE__ */ element("p", { className: "mt-2 text-muted" }, order.paymentMethod === "card" ? "Your payment was approved and your order is confirmed." : "Your order has been placed. Please pay in cash on delivery."), /* @__PURE__ */ element("p", { className: "mt-6 text-sm text-muted" }, "Order reference"), /* @__PURE__ */ element("p", { className: "mt-1 font-mono text-2xl font-bold tracking-wide text-brand-700" }, order.ref), /* @__PURE__ */ element("p", { className: "mt-1 text-xs text-muted" }, "Placed ", formatDateTime(order.createdAt))), /* @__PURE__ */ element("div", { className: "mt-10 divide-y divide-line rounded-2xl border border-line" }, /* @__PURE__ */ element("section", { className: "p-6", "aria-labelledby": "purchased-heading" }, /* @__PURE__ */ element("h2", { id: "purchased-heading", className: "font-semibold" }, "Purchased items"), /* @__PURE__ */ element("ul", { className: "mt-4 space-y-3" }, order.items.map(
      (i) => /* @__PURE__ */ element("li", { key: i.productId, className: "flex items-center gap-3 text-sm" }, /* @__PURE__ */ element("img", { src: i.image, alt: "", className: "h-14 w-14 rounded-md border border-line object-cover" }), /* @__PURE__ */ element("span", { className: "min-w-0 flex-1" }, /* @__PURE__ */ element("span", { className: "block font-medium" }, i.name), /* @__PURE__ */ element("span", { className: "text-muted" }, i.quantity, " \xD7 ", formatLKR(i.unitPrice))), /* @__PURE__ */ element("span", { className: "font-semibold" }, formatLKR(i.unitPrice * i.quantity)))
    )), /* @__PURE__ */ element("div", { className: "mt-5 border-t border-line pt-5" }, /* @__PURE__ */ element(OrderTotals, { subtotal: order.subtotal, discount: order.discount, deliveryFee: order.deliveryFee, total: order.total }))), /* @__PURE__ */ element("div", { className: "grid gap-6 p-6 sm:grid-cols-2" }, /* @__PURE__ */ element("section", { "aria-labelledby": "delivery-heading" }, /* @__PURE__ */ element("h2", { id: "delivery-heading", className: "font-semibold" }, "Delivery details"), /* @__PURE__ */ element("address", { className: "mt-2 text-sm not-italic leading-relaxed text-muted" }, /* @__PURE__ */ element("span", { className: "font-medium text-navy" }, order.delivery.name), /* @__PURE__ */ element("br", null), order.delivery.address, ", ", order.delivery.city, /* @__PURE__ */ element("br", null), order.delivery.phone, /* @__PURE__ */ element("br", null), order.delivery.email), order.delivery.notes && /* @__PURE__ */ element("p", { className: "mt-2 text-sm text-muted" }, "Notes: ", order.delivery.notes)), /* @__PURE__ */ element("section", { "aria-labelledby": "payment-heading" }, /* @__PURE__ */ element("h2", { id: "payment-heading", className: "font-semibold" }, "Payment"), /* @__PURE__ */ element("p", { className: "mt-2 text-sm text-muted" }, paymentMethodLabel(order.paymentMethod)), /* @__PURE__ */ element("div", { className: "mt-2" }, /* @__PURE__ */ element(StatusPill, { tone: paymentStatusTone(order.paymentStatus) }, "Payment ", order.paymentStatus.toLowerCase())), order.transactionId && /* @__PURE__ */ element("p", { className: "mt-2 font-mono text-xs text-muted" }, order.transactionId)))), /* @__PURE__ */ element("div", { className: "mt-8 flex flex-wrap justify-center gap-3" }, /* @__PURE__ */ element(Link, { to: "/shop", className: "btn-primary px-6" }, "Continue shopping"), lines.length > 0 && /* @__PURE__ */ element(Link, { to: "/cart", className: "btn-secondary px-6" }, "View remaining cart items (", lines.length, ")"))));
  }

  // original/src/pages/AdminLogin.tsx
  function AdminLogin() {
    const { session, login } = useAuth();
    const navigate2 = useNavigate();
    const location2 = useLocation();
    const from = location2.state?.from ?? "/admin";
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    if (session) return /* @__PURE__ */ element(Navigate, { to: "/admin", replace: true });
    async function handleSubmit(e) {
      e.preventDefault();
      if (submitting) return;
      if (!email.trim() || !password) {
        setError("Enter both your email and password.");
        return;
      }
      setSubmitting(true);
      setError(null);
      try {
        await login(email, password);
        toast.success("Signed in to the admin dashboard");
        navigate2(from, { replace: true });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Sign in failed.");
        setSubmitting(false);
      }
    }
    return /* @__PURE__ */ element("div", { className: "container-page flex justify-center py-12 lg:py-20" }, /* @__PURE__ */ element("div", { className: "w-full max-w-md" }, /* @__PURE__ */ element("div", { className: "text-center" }, /* @__PURE__ */ element("span", { className: "mx-auto grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand-700" }, /* @__PURE__ */ element(ShieldCheckIcon, { className: "h-6 w-6", "aria-hidden": "true" })), /* @__PURE__ */ element("h1", { className: "mt-4 text-2xl font-bold tracking-tight" }, "Admin login"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "Manage products, offers, orders and shop content.")), /* @__PURE__ */ element("form", { noValidate: true, onSubmit: handleSubmit, className: "mt-8 rounded-2xl border border-line bg-white p-6 shadow-card" }, error && /* @__PURE__ */ element("div", { className: "mb-5 flex gap-2 rounded-lg bg-danger-soft p-3 text-sm font-medium text-danger", role: "alert" }, /* @__PURE__ */ element(AlertCircleIcon, { className: "h-4 w-4 shrink-0 translate-y-0.5", "aria-hidden": "true" }), error), /* @__PURE__ */ element("div", { className: "space-y-5" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "admin-email", className: "label" }, "Email"), /* @__PURE__ */ element("input", { id: "admin-email", type: "email", autoComplete: "username", className: "input", value: email, onChange: (e) => setEmail(e.target.value), "aria-invalid": !!error })), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "admin-password", className: "label" }, "Password"), /* @__PURE__ */ element("div", { className: "relative" }, /* @__PURE__ */ element(
      "input",
      {
        id: "admin-password",
        type: showPassword ? "text" : "password",
        autoComplete: "current-password",
        className: "input pr-11",
        value: password,
        onChange: (e) => setPassword(e.target.value),
        "aria-invalid": !!error
      }
    ), /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        onClick: () => setShowPassword((v) => !v),
        className: "absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-surface hover:text-navy",
        "aria-label": showPassword ? "Hide password" : "Show password"
      },
      showPassword ? /* @__PURE__ */ element(EyeOffIcon, { className: "h-4 w-4" }) : /* @__PURE__ */ element(EyeIcon, { className: "h-4 w-4" })
    )))), /* @__PURE__ */ element("button", { type: "submit", className: "btn-primary mt-6 w-full py-3", disabled: submitting }, submitting && /* @__PURE__ */ element(Loader2Icon, { className: "h-4 w-4 animate-spin", "aria-hidden": "true" }), submitting ? "Signing in\u2026" : "Sign in")), /* @__PURE__ */ element("div", { className: "mt-5 rounded-xl border border-dashed border-brand-200 bg-brand-50 p-4 text-sm" }, /* @__PURE__ */ element("p", { className: "flex items-center gap-2 font-semibold text-brand-800" }, /* @__PURE__ */ element(KeyRoundIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "Demo admin credentials"), /* @__PURE__ */ element("dl", { className: "mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-navy" }, /* @__PURE__ */ element("dt", { className: "text-muted" }, "Email"), /* @__PURE__ */ element("dd", { className: "font-mono" }, DEMO_ADMIN.email), /* @__PURE__ */ element("dt", { className: "text-muted" }, "Password"), /* @__PURE__ */ element("dd", { className: "font-mono" }, DEMO_ADMIN.password)), /* @__PURE__ */ element(
      "button",
      {
        type: "button",
        className: "btn-secondary btn-sm mt-3",
        onClick: () => {
          setEmail(DEMO_ADMIN.email);
          setPassword(DEMO_ADMIN.password);
          setError(null);
        }
      },
      "Fill demo credentials"
    ), /* @__PURE__ */ element("p", { className: "mt-3 text-xs text-muted" }, "Prototype only \u2014 replace with secure backend authentication before going live."))));
  }

  // original/src/components/admin/AdminOverview.tsx
  function AdminOverview({ onNavigate }) {
    const { products, orders, offers } = useStore();
    const validOrders = orders.filter((o) => o.status !== "Cancelled");
    const sales = validOrders.reduce((sum, o) => sum + o.total, 0);
    const paid = validOrders.filter((o) => o.paymentStatus === "Paid").reduce((sum, o) => sum + o.total, 0);
    const lowStock = products.filter((p) => p.stock <= LOW_STOCK_THRESHOLD).sort((a, b) => a.stock - b.stock);
    const liveOffers = offers.filter(isOfferLive).length;
    const minor = [
      { label: "Products", value: products.length, note: `${liveOffers} live offers`, tab: "products" },
      { label: "Orders", value: orders.length, note: `${orders.filter((o) => o.status === "Pending").length} pending`, tab: "orders" },
      { label: "Low stock", value: lowStock.length, note: `${products.filter((p) => p.stock <= 0).length} out of stock`, tab: "products" }
    ];
    return /* @__PURE__ */ element("div", { className: "space-y-8" }, /* @__PURE__ */ element("h1", { className: "text-2xl font-bold tracking-tight" }, "Dashboard"), /* @__PURE__ */ element("div", { className: "grid gap-4 md:grid-cols-2 xl:grid-cols-[1.6fr_1fr_1fr_1fr]" }, /* @__PURE__ */ element("div", { className: "rounded-xl bg-navy p-6 text-white md:col-span-2 xl:col-span-1" }, /* @__PURE__ */ element("p", { className: "text-sm text-white/70" }, "Total sales (excl. cancelled)"), /* @__PURE__ */ element("p", { className: "mt-2 text-3xl font-bold tracking-tight" }, formatLKR(sales)), /* @__PURE__ */ element("p", { className: "mt-3 text-sm text-white/70" }, formatLKR(paid), " paid \xB7 ", formatLKR(sales - paid), " awaiting payment")), minor.map(
      (s) => /* @__PURE__ */ element(
        "button",
        {
          key: s.label,
          type: "button",
          onClick: () => onNavigate(s.tab),
          className: "lift rounded-xl border border-line bg-white p-5 text-left"
        },
        /* @__PURE__ */ element("p", { className: "text-sm text-muted" }, s.label),
        /* @__PURE__ */ element("p", { className: "mt-1 text-2xl font-bold" }, s.value),
        /* @__PURE__ */ element("p", { className: "mt-1 text-xs text-muted" }, s.note)
      )
    )), /* @__PURE__ */ element("div", { className: "grid gap-6 xl:grid-cols-[1.3fr_1fr]" }, /* @__PURE__ */ element("section", { className: "rounded-xl border border-line bg-white", "aria-labelledby": "recent-orders-heading" }, /* @__PURE__ */ element("div", { className: "flex items-center justify-between border-b border-line px-5 py-4" }, /* @__PURE__ */ element("h2", { id: "recent-orders-heading", className: "font-semibold" }, "Recent orders"), /* @__PURE__ */ element("button", { type: "button", onClick: () => onNavigate("orders"), className: "rounded text-sm font-medium text-brand-700 hover:underline" }, "View all")), orders.length === 0 ? /* @__PURE__ */ element("p", { className: "px-5 py-10 text-center text-sm text-muted" }, "No orders yet. Place a demo order from the storefront to see it here.") : /* @__PURE__ */ element("ul", { className: "divide-y divide-line" }, orders.slice(0, 6).map(
      (o) => /* @__PURE__ */ element("li", { key: o.ref, className: "flex items-center gap-4 px-5 py-3 text-sm" }, /* @__PURE__ */ element("div", { className: "min-w-0 flex-1" }, /* @__PURE__ */ element("p", { className: "font-mono font-semibold" }, o.ref), /* @__PURE__ */ element("p", { className: "truncate text-xs text-muted" }, o.delivery.name, " \xB7 ", formatDateTime(o.createdAt))), /* @__PURE__ */ element(StatusPill, { tone: orderStatusTone(o.status) }, o.status), /* @__PURE__ */ element("p", { className: "w-28 text-right font-semibold" }, formatLKR(o.total)))
    ))), /* @__PURE__ */ element("section", { className: "rounded-xl border border-line bg-white", "aria-labelledby": "low-stock-heading" }, /* @__PURE__ */ element("div", { className: "flex items-center justify-between border-b border-line px-5 py-4" }, /* @__PURE__ */ element("h2", { id: "low-stock-heading", className: "font-semibold" }, "Low-stock products"), /* @__PURE__ */ element("span", { className: "text-xs text-muted" }, "\u2264 ", LOW_STOCK_THRESHOLD, " units")), lowStock.length === 0 ? /* @__PURE__ */ element("p", { className: "px-5 py-10 text-center text-sm text-muted" }, "All products are well stocked.") : /* @__PURE__ */ element("ul", { className: "divide-y divide-line" }, lowStock.map(
      (p) => /* @__PURE__ */ element("li", { key: p.id, className: "flex items-center gap-3 px-5 py-3 text-sm" }, /* @__PURE__ */ element("img", { src: p.images[0], alt: "", className: "h-10 w-10 rounded-md border border-line object-cover" }), /* @__PURE__ */ element("span", { className: "min-w-0 flex-1 truncate font-medium" }, p.name), /* @__PURE__ */ element(StatusPill, { tone: p.stock <= 0 ? "danger" : "warning" }, p.stock <= 0 ? "Out of stock" : `${p.stock} left`))
    )))));
  }

  // original/src/components/ConfirmDialog.tsx
  function ConfirmDialog({ open, title, message, confirmLabel = "Delete", onConfirm, onCancel }) {
    return /* @__PURE__ */ element(
      Modal,
      {
        open,
        onClose: onCancel,
        title,
        size: "sm",
        footer: /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary", onClick: onCancel }, "Cancel"), /* @__PURE__ */ element("button", { type: "button", className: "btn-danger", onClick: onConfirm }, confirmLabel))
      },
      /* @__PURE__ */ element("p", { className: "text-sm text-muted" }, message)
    );
  }

  // original/src/components/admin/ProductForm.tsx
  var MAX_UPLOAD_BYTES = 1.5 * 1024 * 1024;
  function toState(p) {
    return {
      name: p?.name ?? "",
      category: p?.category ?? "Laptops",
      brand: p?.brand ?? "",
      description: p?.description ?? "",
      specs: p?.specs.map((s) => `${s.label}: ${s.value}`).join("\n") ?? "",
      image: p?.images[0] ?? "",
      gallery: p?.images.slice(1).join("\n") ?? "",
      price: p ? String(p.price) : "",
      stock: p ? String(p.stock) : "",
      warranty: p?.warranty ?? "",
      featured: p?.featured ?? false
    };
  }
  function parseSpecs(text) {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const specs = [];
    for (const line of lines) {
      const idx = line.indexOf(":");
      if (idx <= 0 || idx === line.length - 1) return null;
      specs.push({ label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() });
    }
    return specs;
  }
  function validate(s) {
    const e = {};
    if (!s.name.trim()) e.name = "Product name is required.";
    if (!s.brand.trim()) e.brand = "Brand is required.";
    if (s.description.trim().length < 10) e.description = "Add a description of at least 10 characters.";
    if (!s.image.trim()) e.image = "Add an image URL or upload an image.";
    if (s.specs.trim() && !parseSpecs(s.specs)) e.specs = 'Use one "Label: Value" pair per line.';
    const price = Number(s.price);
    if (s.price.trim() === "" || Number.isNaN(price)) e.price = "Price is required.";
    else if (price < 0) e.price = "Price cannot be negative.";
    else if (price === 0) e.price = "Price must be greater than zero.";
    const stock = Number(s.stock);
    if (s.stock.trim() === "" || Number.isNaN(stock)) e.stock = "Stock quantity is required.";
    else if (stock < 0) e.stock = "Stock cannot be negative.";
    else if (!Number.isInteger(stock)) e.stock = "Stock must be a whole number.";
    if (!s.warranty.trim()) e.warranty = "Warranty information is required.";
    return e;
  }
  function ProductForm({ formId, initial, onSubmit }) {
    const [state, setState] = useState(() => toState(initial));
    const [errors, setErrors] = useState({});
    function set(key, value) {
      setState((s) => ({ ...s, [key]: value }));
      if (errors[key]) setErrors((e) => ({ ...e, [key]: void 0 }));
    }
    function handleUpload(e) {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        setErrors((er) => ({ ...er, image: "Please choose an image file." }));
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setErrors((er) => ({ ...er, image: "Image is too large for demo storage (max 1.5 MB). Use an image URL instead." }));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => set("image", String(reader.result));
      reader.readAsDataURL(file);
    }
    function handleSubmit(e) {
      e.preventDefault();
      const found = validate(state);
      setErrors(found);
      if (hasErrors(found)) {
        const first = Object.keys(found).find((k) => found[k]);
        if (first) document.getElementById(`pf-${first}`)?.focus();
        return;
      }
      const gallery = state.gallery.split("\n").map((l) => l.trim()).filter(Boolean);
      onSubmit({
        name: state.name.trim(),
        category: state.category,
        brand: state.brand.trim(),
        description: state.description.trim(),
        specs: parseSpecs(state.specs) ?? [],
        images: [state.image.trim(), ...gallery],
        price: Math.round(Number(state.price)),
        stock: Number(state.stock),
        warranty: state.warranty.trim(),
        featured: state.featured
      });
    }
    return /* @__PURE__ */ element("form", { id: formId, noValidate: true, onSubmit: handleSubmit, className: "grid gap-5 sm:grid-cols-2" }, /* @__PURE__ */ element(TextField, { id: "pf-name", label: "Product name", value: state.name, error: errors.name, onChange: (e) => set("name", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "pf-category", className: "label" }, "Category"), /* @__PURE__ */ element("select", { id: "pf-category", className: "input", value: state.category, onChange: (e) => set("category", e.target.value) }, categories.map(
      (c) => /* @__PURE__ */ element("option", { key: c.name, value: c.name }, c.name)
    ))), /* @__PURE__ */ element(TextField, { id: "pf-brand", label: "Brand", value: state.brand, error: errors.brand, onChange: (e) => set("brand", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "pf-price", type: "number", min: 0, step: 1, label: "Price (LKR)", value: state.price, error: errors.price, onChange: (e) => set("price", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "pf-stock", type: "number", min: 0, step: 1, label: "Stock quantity", value: state.stock, error: errors.stock, onChange: (e) => set("stock", e.target.value) }), /* @__PURE__ */ element(TextAreaField, { id: "pf-description", label: "Description", rows: 3, value: state.description, error: errors.description, onChange: (e) => set("description", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(
      TextAreaField,
      {
        id: "pf-specs",
        label: "Specifications",
        optional: true,
        rows: 4,
        placeholder: "Processor: Intel Core i7\nMemory: 16GB",
        hint: 'One "Label: Value" pair per line.',
        value: state.specs,
        error: errors.specs,
        onChange: (e) => set("specs", e.target.value),
        wrapperClassName: "sm:col-span-2"
      }
    ), /* @__PURE__ */ element("div", { className: "sm:col-span-2" }, /* @__PURE__ */ element("label", { htmlFor: "pf-image", className: "label" }, "Main image"), /* @__PURE__ */ element("div", { className: "flex gap-4" }, /* @__PURE__ */ element("div", { className: "grid h-24 w-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface" }, state.image ? /* @__PURE__ */ element("img", { src: state.image, alt: "Main image preview", className: "h-full w-full object-cover" }) : /* @__PURE__ */ element(ImageIcon, { className: "h-6 w-6 text-muted", "aria-hidden": "true" })), /* @__PURE__ */ element("div", { className: "min-w-0 flex-1 space-y-2" }, /* @__PURE__ */ element(
      "input",
      {
        id: "pf-image",
        className: "input",
        placeholder: "https://\u2026",
        value: state.image.startsWith("data:") ? "(uploaded image)" : state.image,
        readOnly: state.image.startsWith("data:"),
        "aria-invalid": !!errors.image,
        "aria-describedby": errors.image ? "pf-image-error" : void 0,
        onChange: (e) => set("image", e.target.value)
      }
    ), /* @__PURE__ */ element("div", { className: "flex flex-wrap gap-2" }, /* @__PURE__ */ element("label", { className: "btn-secondary btn-sm cursor-pointer focus-within:ring-2 focus-within:ring-brand-600" }, /* @__PURE__ */ element(UploadIcon, { className: "h-3.5 w-3.5", "aria-hidden": "true" }), "Upload image", /* @__PURE__ */ element("input", { type: "file", accept: "image/*", className: "sr-only", onChange: handleUpload })), state.image && /* @__PURE__ */ element("button", { type: "button", className: "btn-ghost btn-sm", onClick: () => set("image", "") }, "Clear")), errors.image && /* @__PURE__ */ element("p", { id: "pf-image-error", className: "field-error" }, errors.image)))), /* @__PURE__ */ element(
      TextAreaField,
      {
        id: "pf-gallery",
        label: "Additional image URLs",
        optional: true,
        rows: 2,
        hint: "One URL per line \u2014 shown as thumbnails on the product page.",
        value: state.gallery,
        onChange: (e) => set("gallery", e.target.value),
        wrapperClassName: "sm:col-span-2"
      }
    ), /* @__PURE__ */ element(TextField, { id: "pf-warranty", label: "Warranty", placeholder: "e.g. 2 years official warranty", value: state.warranty, error: errors.warranty, onChange: (e) => set("warranty", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element("label", { className: "flex cursor-pointer items-center gap-2.5 text-sm sm:col-span-2" }, /* @__PURE__ */ element("input", { type: "checkbox", className: "checkbox", checked: state.featured, onChange: (e) => set("featured", e.target.checked) }), "Show in \u201CFeatured products\u201D on the homepage"));
  }

  // original/src/components/admin/ProductsManager.tsx
  function ProductsManager() {
    const { products, addProduct, updateProduct, deleteProduct } = useStore();
    const [query, setQuery] = useState("");
    const [category, setCategory] = useState("all");
    const [editing, setEditing] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      return products.filter(
        (p) => (category === "all" || p.category === category) && (!q || `${p.name} ${p.brand}`.toLowerCase().includes(q))
      );
    }, [products, query, category]);
    const editingProduct = editing && editing !== "new" ? editing : void 0;
    return /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("div", { className: "flex flex-wrap items-center justify-between gap-4" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h1", { className: "text-2xl font-bold tracking-tight" }, "Products"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, products.length, " products in the catalogue")), /* @__PURE__ */ element("button", { type: "button", className: "btn-primary", onClick: () => setEditing("new") }, /* @__PURE__ */ element(PlusIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "Add product")), /* @__PURE__ */ element("div", { className: "mt-6 flex flex-col gap-3 sm:flex-row" }, /* @__PURE__ */ element("div", { className: "relative flex-1" }, /* @__PURE__ */ element("label", { htmlFor: "admin-product-search", className: "sr-only" }, "Search products"), /* @__PURE__ */ element(SearchIcon, { className: "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted", "aria-hidden": "true" }), /* @__PURE__ */ element("input", { id: "admin-product-search", type: "search", className: "input pl-9", placeholder: "Search by name or brand", value: query, onChange: (e) => setQuery(e.target.value) })), /* @__PURE__ */ element("label", { htmlFor: "admin-product-category", className: "sr-only" }, "Filter by category"), /* @__PURE__ */ element("select", { id: "admin-product-category", className: "input sm:w-56", value: category, onChange: (e) => setCategory(e.target.value) }, /* @__PURE__ */ element("option", { value: "all" }, "All categories"), categories.map(
      (c) => /* @__PURE__ */ element("option", { key: c.name, value: c.name }, c.name)
    ))), /* @__PURE__ */ element("div", { className: "mt-5 overflow-x-auto rounded-xl border border-line bg-white" }, /* @__PURE__ */ element("table", { className: "w-full min-w-[760px] text-left text-sm" }, /* @__PURE__ */ element("thead", { className: "border-b border-line bg-surface text-xs uppercase tracking-wide text-muted" }, /* @__PURE__ */ element("tr", null, /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Product"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Category"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 text-right font-semibold" }, "Price"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Stock"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 text-right font-semibold" }, "Actions"))), /* @__PURE__ */ element("tbody", { className: "divide-y divide-line" }, filtered.map(
      (p) => /* @__PURE__ */ element("tr", { key: p.id, className: "transition-colors duration-150 hover:bg-surface/60" }, /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("div", { className: "flex items-center gap-3" }, /* @__PURE__ */ element("img", { src: p.images[0], alt: "", className: "h-11 w-11 shrink-0 rounded-md border border-line object-cover" }), /* @__PURE__ */ element("div", { className: "min-w-0" }, /* @__PURE__ */ element("p", { className: "font-medium" }, p.name), /* @__PURE__ */ element("p", { className: "text-xs text-muted" }, p.brand, p.featured ? " \xB7 Featured" : "")))), /* @__PURE__ */ element("td", { className: "px-4 py-3 text-muted" }, p.category), /* @__PURE__ */ element("td", { className: "px-4 py-3 text-right font-medium" }, formatLKR(p.price)), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, p.stock <= 0 ? /* @__PURE__ */ element(StatusPill, { tone: "danger" }, "Out of stock") : p.stock <= LOW_STOCK_THRESHOLD ? /* @__PURE__ */ element(StatusPill, { tone: "warning" }, "Low \xB7 ", p.stock) : /* @__PURE__ */ element("span", null, p.stock)), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("div", { className: "flex justify-end gap-1" }, /* @__PURE__ */ element(Link, { to: `/product/${p.id}`, target: "_blank", rel: "noreferrer", className: "btn-ghost p-2", "aria-label": `View ${p.name} in store` }, /* @__PURE__ */ element(EyeIcon, { className: "h-4 w-4" })), /* @__PURE__ */ element("button", { type: "button", className: "btn-ghost p-2", onClick: () => setEditing(p), "aria-label": `Edit ${p.name}` }, /* @__PURE__ */ element(PencilIcon, { className: "h-4 w-4" })), /* @__PURE__ */ element("button", { type: "button", className: "btn-ghost p-2 text-danger hover:bg-danger-soft", onClick: () => setDeleting(p), "aria-label": `Delete ${p.name}` }, /* @__PURE__ */ element(Trash2Icon, { className: "h-4 w-4" })))))
    ))), filtered.length === 0 && /* @__PURE__ */ element("p", { className: "px-4 py-10 text-center text-sm text-muted" }, "No products match your search.")), /* @__PURE__ */ element(
      Modal,
      {
        open: editing !== null,
        onClose: () => setEditing(null),
        title: editingProduct ? "Edit product" : "Add product",
        size: "lg",
        footer: /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary", onClick: () => setEditing(null) }, "Cancel"), /* @__PURE__ */ element("button", { type: "submit", form: "product-form", className: "btn-primary" }, editingProduct ? "Save changes" : "Add product"))
      },
      /* @__PURE__ */ element(
        ProductForm,
        {
          key: editingProduct?.id ?? "new",
          formId: "product-form",
          initial: editingProduct,
          onSubmit: (input) => {
            if (editingProduct) {
              updateProduct(editingProduct.id, input);
              toast.success("Product updated", { description: input.name });
            } else {
              addProduct(input);
              toast.success("Product added", { description: input.name });
            }
            setEditing(null);
          }
        }
      )
    ), /* @__PURE__ */ element(
      ConfirmDialog,
      {
        open: deleting !== null,
        title: "Delete product?",
        message: `"${deleting?.name ?? ""}" will be removed from the store, any offers and customers' carts. This can't be undone.`,
        confirmLabel: "Delete product",
        onCancel: () => setDeleting(null),
        onConfirm: () => {
          if (deleting) {
            deleteProduct(deleting.id);
            toast.success("Product deleted", { description: deleting.name });
          }
          setDeleting(null);
        }
      }
    ));
  }

  // original/src/components/admin/OfferForm.tsx
  function validate2(s) {
    const e = {};
    if (!s.title.trim()) e.title = "Offer title is required.";
    const pct = Number(s.discountPercent);
    if (!s.discountPercent.trim() || Number.isNaN(pct)) e.discountPercent = "Discount is required.";
    else if (pct < 1 || pct > 90 || !Number.isInteger(pct)) e.discountPercent = "Enter a whole number between 1 and 90.";
    if (!s.startDate) e.startDate = "Start date is required.";
    if (!s.endDate) e.endDate = "End date is required.";
    else if (s.startDate && s.endDate < s.startDate) e.endDate = "End date must be on or after the start date.";
    if (s.productIds.length === 0) e.productIds = "Select at least one product.";
    return e;
  }
  function OfferForm({ formId, initial, onSubmit }) {
    const { products } = useStore();
    const [search, setSearch] = useState("");
    const [errors, setErrors] = useState({});
    const [state, setState] = useState(() => ({
      title: initial?.title ?? "",
      description: initial?.description ?? "",
      discountPercent: initial ? String(initial.discountPercent) : "",
      startDate: initial?.startDate ?? todayISO(),
      endDate: initial?.endDate ?? "",
      active: initial?.active ?? true,
      productIds: initial?.productIds ?? []
    }));
    function set(key, value) {
      setState((s) => ({ ...s, [key]: value }));
      if (errors[key]) setErrors((e) => ({ ...e, [key]: void 0 }));
    }
    function toggleProduct(id) {
      set("productIds", state.productIds.includes(id) ? state.productIds.filter((p) => p !== id) : [...state.productIds, id]);
    }
    function handleSubmit(e) {
      e.preventDefault();
      const found = validate2(state);
      setErrors(found);
      if (hasErrors(found)) {
        const first = Object.keys(found).find((k) => found[k]);
        if (first) document.getElementById(`of-${first}`)?.focus();
        return;
      }
      onSubmit({
        title: state.title.trim(),
        description: state.description.trim(),
        discountPercent: Number(state.discountPercent),
        startDate: state.startDate,
        endDate: state.endDate,
        active: state.active,
        productIds: state.productIds
      });
    }
    const q = search.trim().toLowerCase();
    const visible = products.filter((p) => !q || `${p.name} ${p.brand} ${p.category}`.toLowerCase().includes(q));
    return /* @__PURE__ */ element("form", { id: formId, noValidate: true, onSubmit: handleSubmit, className: "grid gap-5 sm:grid-cols-2" }, /* @__PURE__ */ element(TextField, { id: "of-title", label: "Offer title", value: state.title, error: errors.title, onChange: (e) => set("title", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(TextAreaField, { id: "of-description", label: "Description", optional: true, rows: 2, value: state.description, onChange: (e) => set("description", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(TextField, { id: "of-discountPercent", type: "number", min: 1, max: 90, label: "Discount (%)", value: state.discountPercent, error: errors.discountPercent, onChange: (e) => set("discountPercent", e.target.value) }), /* @__PURE__ */ element("label", { className: "flex cursor-pointer items-center gap-2.5 self-end pb-3 text-sm" }, /* @__PURE__ */ element("input", { type: "checkbox", className: "checkbox", checked: state.active, onChange: (e) => set("active", e.target.checked) }), "Active (applies when within dates)"), /* @__PURE__ */ element(TextField, { id: "of-startDate", type: "date", label: "Start date", value: state.startDate, error: errors.startDate, onChange: (e) => set("startDate", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "of-endDate", type: "date", label: "End date", min: state.startDate, value: state.endDate, error: errors.endDate, onChange: (e) => set("endDate", e.target.value) }), /* @__PURE__ */ element("fieldset", { className: "sm:col-span-2" }, /* @__PURE__ */ element("legend", { className: "label" }, "Products in this offer ", /* @__PURE__ */ element("span", { className: "font-normal text-muted" }, "(", state.productIds.length, " selected)")), /* @__PURE__ */ element("label", { htmlFor: "of-product-search", className: "sr-only" }, "Search products"), /* @__PURE__ */ element("input", { id: "of-product-search", type: "search", className: "input", placeholder: "Search products", value: search, onChange: (e) => setSearch(e.target.value) }), /* @__PURE__ */ element(
      "div",
      {
        id: "of-productIds",
        tabIndex: -1,
        className: `mt-2 max-h-60 divide-y divide-line overflow-y-auto rounded-lg border ${errors.productIds ? "border-danger" : "border-line"}`
      },
      visible.map(
        (p) => /* @__PURE__ */ element("label", { key: p.id, className: "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-surface" }, /* @__PURE__ */ element("input", { type: "checkbox", className: "checkbox", checked: state.productIds.includes(p.id), onChange: () => toggleProduct(p.id) }), /* @__PURE__ */ element("img", { src: p.images[0], alt: "", className: "h-8 w-8 rounded object-cover" }), /* @__PURE__ */ element("span", { className: "min-w-0 flex-1 truncate" }, p.name), /* @__PURE__ */ element("span", { className: "text-xs text-muted" }, formatLKR(p.price)))
      ),
      visible.length === 0 && /* @__PURE__ */ element("p", { className: "px-3 py-4 text-center text-sm text-muted" }, "No products found.")
    ), errors.productIds && /* @__PURE__ */ element("p", { className: "field-error" }, errors.productIds)));
  }

  // original/src/components/admin/OffersManager.tsx
  function OffersManager() {
    const { offers, addOffer, updateOffer, toggleOffer, deleteOffer } = useStore();
    const [editing, setEditing] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const editingOffer = editing && editing !== "new" ? editing : void 0;
    return /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("div", { className: "flex flex-wrap items-center justify-between gap-4" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h1", { className: "text-2xl font-bold tracking-tight" }, "Offers"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "Only active offers within their dates change storefront and checkout prices.")), /* @__PURE__ */ element("button", { type: "button", className: "btn-primary", onClick: () => setEditing("new") }, /* @__PURE__ */ element(PlusIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "Create offer")), /* @__PURE__ */ element("div", { className: "mt-6 overflow-x-auto rounded-xl border border-line bg-white" }, /* @__PURE__ */ element("table", { className: "w-full min-w-[760px] text-left text-sm" }, /* @__PURE__ */ element("thead", { className: "border-b border-line bg-surface text-xs uppercase tracking-wide text-muted" }, /* @__PURE__ */ element("tr", null, /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Offer"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Discount"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Validity"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Status"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Active"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 text-right font-semibold" }, "Actions"))), /* @__PURE__ */ element("tbody", { className: "divide-y divide-line" }, offers.map((o) => {
      const state = getOfferState(o);
      return /* @__PURE__ */ element("tr", { key: o.id, className: "transition-colors duration-150 hover:bg-surface/60" }, /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("p", { className: "font-medium" }, o.title), /* @__PURE__ */ element("p", { className: "text-xs text-muted" }, o.productIds.length, " ", o.productIds.length === 1 ? "product" : "products")), /* @__PURE__ */ element("td", { className: "px-4 py-3 font-semibold" }, o.discountPercent, "%"), /* @__PURE__ */ element("td", { className: "whitespace-nowrap px-4 py-3 text-muted" }, formatDate(o.startDate), " \u2013 ", formatDate(o.endDate)), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element(StatusPill, { tone: offerStateTone(state) }, state)), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": o.active,
          "aria-label": `${o.active ? "Deactivate" : "Activate"} ${o.title}`,
          onClick: () => {
            toggleOffer(o.id);
            toast.success(o.active ? "Offer deactivated" : "Offer activated", { description: o.title });
          },
          className: `relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${o.active ? "bg-brand-600" : "bg-muted/40"}`
        },
        /* @__PURE__ */ element("span", { className: `inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-150 ease-out ${o.active ? "translate-x-5" : "translate-x-0.5"}` })
      )), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("div", { className: "flex justify-end gap-1" }, /* @__PURE__ */ element("button", { type: "button", className: "btn-ghost p-2", onClick: () => setEditing(o), "aria-label": `Edit ${o.title}` }, /* @__PURE__ */ element(PencilIcon, { className: "h-4 w-4" })), /* @__PURE__ */ element("button", { type: "button", className: "btn-ghost p-2 text-danger hover:bg-danger-soft", onClick: () => setDeleting(o), "aria-label": `Delete ${o.title}` }, /* @__PURE__ */ element(Trash2Icon, { className: "h-4 w-4" })))));
    }))), offers.length === 0 && /* @__PURE__ */ element("p", { className: "px-4 py-10 text-center text-sm text-muted" }, "No offers yet. Create one to start a promotion.")), /* @__PURE__ */ element(
      Modal,
      {
        open: editing !== null,
        onClose: () => setEditing(null),
        title: editingOffer ? "Edit offer" : "Create offer",
        size: "lg",
        footer: /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary", onClick: () => setEditing(null) }, "Cancel"), /* @__PURE__ */ element("button", { type: "submit", form: "offer-form", className: "btn-primary" }, editingOffer ? "Save changes" : "Create offer"))
      },
      /* @__PURE__ */ element(
        OfferForm,
        {
          key: editingOffer?.id ?? "new",
          formId: "offer-form",
          initial: editingOffer,
          onSubmit: (input) => {
            if (editingOffer) {
              updateOffer(editingOffer.id, input);
              toast.success("Offer updated", { description: input.title });
            } else {
              addOffer(input);
              toast.success("Offer created", { description: input.title });
            }
            setEditing(null);
          }
        }
      )
    ), /* @__PURE__ */ element(
      ConfirmDialog,
      {
        open: deleting !== null,
        title: "Delete offer?",
        message: `"${deleting?.title ?? ""}" will be removed and its discounts will stop applying immediately.`,
        confirmLabel: "Delete offer",
        onCancel: () => setDeleting(null),
        onConfirm: () => {
          if (deleting) {
            deleteOffer(deleting.id);
            toast.success("Offer deleted", { description: deleting.title });
          }
          setDeleting(null);
        }
      }
    ));
  }

  // original/src/data/statuses.ts
  var orderStatuses = ["Pending", "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"];
  var paymentStatuses = ["Pending", "Paid", "Failed", "Refunded"];

  // original/src/components/admin/OrderDetails.tsx
  function OrderDetails({ order, onStatusChange, onPaymentStatusChange }) {
    const locked = order.status === "Cancelled";
    return /* @__PURE__ */ element("div", { className: "space-y-6" }, /* @__PURE__ */ element("div", { className: "grid gap-4 sm:grid-cols-2" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "detail-status", className: "label" }, "Order status"), /* @__PURE__ */ element("select", { id: "detail-status", className: "input", value: order.status, disabled: locked, onChange: (e) => onStatusChange(e.target.value) }, orderStatuses.map(
      (s) => /* @__PURE__ */ element("option", { key: s, value: s }, s)
    )), locked && /* @__PURE__ */ element("p", { className: "mt-1 text-xs text-muted" }, "Cancelled orders are locked. Items were returned to stock.")), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("label", { htmlFor: "detail-payment", className: "label" }, "Payment status"), /* @__PURE__ */ element("select", { id: "detail-payment", className: "input", value: order.paymentStatus, onChange: (e) => onPaymentStatusChange(e.target.value) }, paymentStatuses.map(
      (s) => /* @__PURE__ */ element("option", { key: s, value: s }, s)
    )), /* @__PURE__ */ element("p", { className: "mt-1 text-xs text-muted" }, paymentMethodLabel(order.paymentMethod), order.transactionId ? ` \xB7 ${order.transactionId}` : ""))), /* @__PURE__ */ element("section", { "aria-labelledby": "od-items" }, /* @__PURE__ */ element("h3", { id: "od-items", className: "font-semibold" }, "Items"), /* @__PURE__ */ element("ul", { className: "mt-3 divide-y divide-line rounded-lg border border-line" }, order.items.map(
      (i) => /* @__PURE__ */ element("li", { key: i.productId, className: "flex items-center gap-3 p-3 text-sm" }, /* @__PURE__ */ element("img", { src: i.image, alt: "", className: "h-10 w-10 rounded object-cover" }), /* @__PURE__ */ element("span", { className: "min-w-0 flex-1" }, /* @__PURE__ */ element("span", { className: "block font-medium" }, i.name), /* @__PURE__ */ element("span", { className: "text-muted" }, i.quantity, " \xD7 ", formatLKR(i.unitPrice))), /* @__PURE__ */ element("span", { className: "font-semibold" }, formatLKR(i.unitPrice * i.quantity)))
    )), /* @__PURE__ */ element("div", { className: "mt-4" }, /* @__PURE__ */ element(OrderTotals, { subtotal: order.subtotal, discount: order.discount, deliveryFee: order.deliveryFee, total: order.total }))), /* @__PURE__ */ element("section", { "aria-labelledby": "od-customer", className: "grid gap-4 rounded-lg bg-surface p-4 text-sm sm:grid-cols-2" }, /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h3", { id: "od-customer", className: "font-semibold" }, "Customer"), /* @__PURE__ */ element("p", { className: "mt-1" }, order.delivery.name), /* @__PURE__ */ element("p", { className: "text-muted" }, order.delivery.email), /* @__PURE__ */ element("p", { className: "text-muted" }, order.delivery.phone)), /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h3", { className: "font-semibold" }, "Delivery address"), /* @__PURE__ */ element("p", { className: "mt-1 text-muted" }, order.delivery.address, ", ", order.delivery.city), order.delivery.notes && /* @__PURE__ */ element("p", { className: "mt-1" }, /* @__PURE__ */ element("span", { className: "font-medium" }, "Notes:"), " ", order.delivery.notes)), /* @__PURE__ */ element("p", { className: "text-xs text-muted sm:col-span-2" }, "Placed ", formatDateTime(order.createdAt))));
  }

  // original/src/components/admin/OrdersManager.tsx
  function OrdersManager() {
    const { orders, updateOrder } = useStore();
    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [viewingRef, setViewingRef] = useState(null);
    const viewing = orders.find((o) => o.ref === viewingRef) ?? null;
    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      return orders.filter(
        (o) => (statusFilter === "all" || o.status === statusFilter) && (!q || `${o.ref} ${o.delivery.name} ${o.delivery.email}`.toLowerCase().includes(q))
      );
    }, [orders, query, statusFilter]);
    function changeStatus(order, status) {
      if (status === order.status) return;
      updateOrder(order.ref, { status });
      toast.success(`Order ${order.ref} \u2192 ${status}`, {
        description: status === "Cancelled" ? "Items were returned to stock." : void 0
      });
    }
    function changePayment(order, paymentStatus) {
      updateOrder(order.ref, { paymentStatus });
      toast.success(`Payment marked ${paymentStatus.toLowerCase()}`, { description: order.ref });
    }
    return /* @__PURE__ */ element("div", null, /* @__PURE__ */ element("h1", { className: "text-2xl font-bold tracking-tight" }, "Orders"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, orders.length, " orders placed"), orders.length === 0 ? /* @__PURE__ */ element("div", { className: "mt-6" }, /* @__PURE__ */ element(EmptyState, { icon: ReceiptIcon, title: "No orders yet", description: "Orders placed through the storefront checkout will appear here." })) : /* @__PURE__ */ element(Fragment, null, /* @__PURE__ */ element("div", { className: "mt-6 flex flex-col gap-3 sm:flex-row" }, /* @__PURE__ */ element("div", { className: "relative flex-1" }, /* @__PURE__ */ element("label", { htmlFor: "order-search", className: "sr-only" }, "Search orders"), /* @__PURE__ */ element(SearchIcon, { className: "pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted", "aria-hidden": "true" }), /* @__PURE__ */ element("input", { id: "order-search", type: "search", className: "input pl-9", placeholder: "Search by reference, name or email", value: query, onChange: (e) => setQuery(e.target.value) })), /* @__PURE__ */ element("label", { htmlFor: "order-status-filter", className: "sr-only" }, "Filter by status"), /* @__PURE__ */ element("select", { id: "order-status-filter", className: "input sm:w-48", value: statusFilter, onChange: (e) => setStatusFilter(e.target.value) }, /* @__PURE__ */ element("option", { value: "all" }, "All statuses"), orderStatuses.map(
      (s) => /* @__PURE__ */ element("option", { key: s, value: s }, s)
    ))), /* @__PURE__ */ element("div", { className: "mt-5 overflow-x-auto rounded-xl border border-line bg-white" }, /* @__PURE__ */ element("table", { className: "w-full min-w-[860px] text-left text-sm" }, /* @__PURE__ */ element("thead", { className: "border-b border-line bg-surface text-xs uppercase tracking-wide text-muted" }, /* @__PURE__ */ element("tr", null, /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Order"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Customer"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 text-right font-semibold" }, "Total"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Payment"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 font-semibold" }, "Status"), /* @__PURE__ */ element("th", { scope: "col", className: "px-4 py-3 text-right font-semibold" }, /* @__PURE__ */ element("span", { className: "sr-only" }, "Actions")))), /* @__PURE__ */ element("tbody", { className: "divide-y divide-line" }, filtered.map(
      (o) => /* @__PURE__ */ element("tr", { key: o.ref, className: "transition-colors duration-150 hover:bg-surface/60" }, /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("p", { className: "font-mono font-semibold" }, o.ref), /* @__PURE__ */ element("p", { className: "text-xs text-muted" }, formatDateTime(o.createdAt))), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("p", { className: "font-medium" }, o.delivery.name), /* @__PURE__ */ element("p", { className: "text-xs text-muted" }, o.items.reduce((s, i) => s + i.quantity, 0), " items \xB7 ", o.delivery.city)), /* @__PURE__ */ element("td", { className: "px-4 py-3 text-right font-semibold" }, formatLKR(o.total)), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("div", { className: "flex flex-col items-start gap-1" }, /* @__PURE__ */ element(StatusPill, { tone: paymentStatusTone(o.paymentStatus) }, o.paymentStatus), /* @__PURE__ */ element("span", { className: "text-xs text-muted" }, o.paymentMethod === "card" ? "Card" : "COD"))), /* @__PURE__ */ element("td", { className: "px-4 py-3" }, /* @__PURE__ */ element("label", { htmlFor: `status-${o.ref}`, className: "sr-only" }, "Status for ", o.ref), /* @__PURE__ */ element(
        "select",
        {
          id: `status-${o.ref}`,
          className: "input w-36 py-1.5",
          value: o.status,
          disabled: o.status === "Cancelled",
          onChange: (e) => changeStatus(o, e.target.value)
        },
        orderStatuses.map(
          (s) => /* @__PURE__ */ element("option", { key: s, value: s }, s)
        )
      )), /* @__PURE__ */ element("td", { className: "px-4 py-3 text-right" }, /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary btn-sm", onClick: () => setViewingRef(o.ref) }, "View details")))
    ))), filtered.length === 0 && /* @__PURE__ */ element("p", { className: "px-4 py-10 text-center text-sm text-muted" }, "No orders match your filters."))), /* @__PURE__ */ element(Modal, { open: viewing !== null, onClose: () => setViewingRef(null), title: viewing ? `Order ${viewing.ref}` : "Order", size: "lg" }, viewing && /* @__PURE__ */ element(
      OrderDetails,
      {
        order: viewing,
        onStatusChange: (s) => changeStatus(viewing, s),
        onPaymentStatusChange: (s) => changePayment(viewing, s)
      }
    )));
  }

  // original/src/components/admin/ContentEditor.tsx
  function validate3(s) {
    const e = {};
    if (!s.name.trim()) e.name = "Shop name is required.";
    if (!s.intro.trim()) e.intro = "Shop introduction is required.";
    if (!s.mission.trim()) e.mission = "Mission is required.";
    if (!s.quality.trim()) e.quality = "Quality & warranty text is required.";
    if (!s.reasons.trim()) e.reasons = "Add at least one reason.";
    if (!s.phone.trim()) e.phone = "Phone number is required.";
    if (!isValidEmail(s.email)) e.email = "Enter a valid email address.";
    if (!s.address.trim()) e.address = "Address is required.";
    if (!s.hours.trim()) e.hours = "Opening hours are required.";
    return e;
  }
  function ContentEditor() {
    const { shopInfo, updateShopInfo, resetDemoData } = useStore();
    const [state, setState] = useState({ ...shopInfo, reasons: shopInfo.reasons.join("\n") });
    const [errors, setErrors] = useState({});
    const [confirmReset, setConfirmReset] = useState(false);
    function set(key, value) {
      setState((s) => ({ ...s, [key]: value }));
      if (errors[key]) setErrors((e) => ({ ...e, [key]: void 0 }));
    }
    function handleSubmit(e) {
      e.preventDefault();
      const found = validate3(state);
      setErrors(found);
      if (hasErrors(found)) {
        const first = Object.keys(found).find((k) => found[k]);
        if (first) document.getElementById(`ce-${first}`)?.focus();
        toast.error("Please fix the highlighted fields.");
        return;
      }
      updateShopInfo({
        name: state.name.trim(),
        tagline: state.tagline.trim(),
        intro: state.intro.trim(),
        mission: state.mission.trim(),
        quality: state.quality.trim(),
        reasons: state.reasons.split("\n").map((r) => r.trim()).filter(Boolean),
        phone: state.phone.trim(),
        email: state.email.trim(),
        address: state.address.trim(),
        hours: state.hours.trim()
      });
      toast.success("Shop content saved", { description: "Changes are live in the storefront." });
    }
    return /* @__PURE__ */ element("div", { className: "max-w-3xl" }, /* @__PURE__ */ element("h1", { className: "text-2xl font-bold tracking-tight" }, "About & Contact"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "Edit the shop name, About Us page content and contact details shown across the store."), /* @__PURE__ */ element("form", { noValidate: true, onSubmit: handleSubmit, className: "mt-6 space-y-8" }, /* @__PURE__ */ element("section", { className: "rounded-xl border border-line bg-white p-5 sm:p-6", "aria-labelledby": "ce-brand-heading" }, /* @__PURE__ */ element("h2", { id: "ce-brand-heading", className: "font-semibold" }, "Shop identity"), /* @__PURE__ */ element("div", { className: "mt-4 grid gap-5 sm:grid-cols-2" }, /* @__PURE__ */ element(TextField, { id: "ce-name", label: "Shop name", value: state.name, error: errors.name, onChange: (e) => set("name", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "ce-tagline", label: "Tagline", optional: true, value: state.tagline, onChange: (e) => set("tagline", e.target.value) }))), /* @__PURE__ */ element("section", { className: "rounded-xl border border-line bg-white p-5 sm:p-6", "aria-labelledby": "ce-about-heading" }, /* @__PURE__ */ element("h2", { id: "ce-about-heading", className: "font-semibold" }, "About Us page"), /* @__PURE__ */ element("div", { className: "mt-4 space-y-5" }, /* @__PURE__ */ element(TextAreaField, { id: "ce-intro", label: "Shop introduction", rows: 3, value: state.intro, error: errors.intro, onChange: (e) => set("intro", e.target.value) }), /* @__PURE__ */ element(TextAreaField, { id: "ce-mission", label: "Mission", rows: 2, value: state.mission, error: errors.mission, onChange: (e) => set("mission", e.target.value) }), /* @__PURE__ */ element(TextAreaField, { id: "ce-quality", label: "Product quality & warranty support", rows: 3, value: state.quality, error: errors.quality, onChange: (e) => set("quality", e.target.value) }), /* @__PURE__ */ element(TextAreaField, { id: "ce-reasons", label: "Reasons to choose us", hint: "One reason per line.", rows: 5, value: state.reasons, error: errors.reasons, onChange: (e) => set("reasons", e.target.value) }))), /* @__PURE__ */ element("section", { className: "rounded-xl border border-line bg-white p-5 sm:p-6", "aria-labelledby": "ce-contact-heading" }, /* @__PURE__ */ element("h2", { id: "ce-contact-heading", className: "font-semibold" }, "Contact information"), /* @__PURE__ */ element("div", { className: "mt-4 grid gap-5 sm:grid-cols-2" }, /* @__PURE__ */ element(TextField, { id: "ce-phone", type: "tel", label: "Phone", value: state.phone, error: errors.phone, onChange: (e) => set("phone", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "ce-email", type: "email", label: "Email", value: state.email, error: errors.email, onChange: (e) => set("email", e.target.value) }), /* @__PURE__ */ element(TextField, { id: "ce-address", label: "Address", value: state.address, error: errors.address, onChange: (e) => set("address", e.target.value), wrapperClassName: "sm:col-span-2" }), /* @__PURE__ */ element(TextAreaField, { id: "ce-hours", label: "Opening hours", hint: "One line per day range.", rows: 3, value: state.hours, error: errors.hours, onChange: (e) => set("hours", e.target.value), wrapperClassName: "sm:col-span-2" }))), /* @__PURE__ */ element("div", { className: "flex justify-end" }, /* @__PURE__ */ element("button", { type: "submit", className: "btn-primary px-6" }, "Save changes"))), /* @__PURE__ */ element("section", { className: "mt-12 rounded-xl border border-red-200 bg-white p-5 sm:p-6", "aria-labelledby": "ce-reset-heading" }, /* @__PURE__ */ element("h2", { id: "ce-reset-heading", className: "font-semibold text-danger" }, "Reset demo data"), /* @__PURE__ */ element("p", { className: "mt-1 text-sm text-muted" }, "Restore the original sample products, offers and shop content, and clear all demo orders."), /* @__PURE__ */ element("button", { type: "button", className: "btn-secondary mt-4 text-danger hover:border-red-200 hover:bg-danger-soft hover:text-danger", onClick: () => setConfirmReset(true) }, "Reset demo data")), /* @__PURE__ */ element(
      ConfirmDialog,
      {
        open: confirmReset,
        title: "Reset all demo data?",
        message: "Products, offers, orders and shop content will be restored to the original sample data. This can't be undone.",
        confirmLabel: "Reset data",
        onCancel: () => setConfirmReset(false),
        onConfirm: () => {
          resetDemoData();
          setState({ ...seedShopInfo, reasons: seedShopInfo.reasons.join("\n") });
          setErrors({});
          setConfirmReset(false);
          toast.success("Demo data restored");
        }
      }
    ));
  }

  // original/src/pages/AdminDashboard.tsx
  var tabs = [
    { id: "overview", label: "Dashboard", icon: LayoutDashboardIcon },
    { id: "products", label: "Products", icon: PackageIcon },
    { id: "offers", label: "Offers", icon: TagIcon },
    { id: "orders", label: "Orders", icon: ReceiptIcon },
    { id: "content", label: "About & Contact", icon: FileTextIcon }
  ];
  function AdminDashboard() {
    const [params, setParams] = useSearchParams();
    const { session, logout } = useAuth();
    const { shopInfo, orders } = useStore();
    const navigate2 = useNavigate();
    const requested = params.get("tab");
    const tab = tabs.some((t) => t.id === requested) ? requested : "overview";
    const pendingOrders = orders.filter((o) => o.status === "Pending").length;
    function setTab(next) {
      setParams(next === "overview" ? {} : { tab: next });
    }
    function handleLogout() {
      logout();
      toast.success("Signed out");
      navigate2("/admin/login", { replace: true });
    }
    return /* @__PURE__ */ element("div", { className: "min-h-screen w-full bg-surface" }, /* @__PURE__ */ element("header", { className: "sticky top-0 z-30 border-b border-line bg-white" }, /* @__PURE__ */ element("div", { className: "flex h-16 items-center justify-between gap-4 px-4 lg:px-8" }, /* @__PURE__ */ element(Link, { to: "/admin", className: "flex items-center gap-2 rounded-lg", onClick: () => setTab("overview") }, /* @__PURE__ */ element("span", { className: "grid h-9 w-9 place-items-center rounded-lg bg-navy text-white" }, /* @__PURE__ */ element(CpuIcon, { className: "h-5 w-5", "aria-hidden": "true" })), /* @__PURE__ */ element("span", { className: "font-extrabold tracking-tight" }, shopInfo.name), /* @__PURE__ */ element("span", { className: "rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700" }, "Admin")), /* @__PURE__ */ element("div", { className: "flex items-center gap-2" }, /* @__PURE__ */ element("span", { className: "hidden text-sm text-muted md:inline" }, session?.email), /* @__PURE__ */ element(Link, { to: "/", target: "_blank", rel: "noreferrer", className: "btn-ghost btn-sm hidden sm:inline-flex" }, /* @__PURE__ */ element(ExternalLinkIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "View store"), /* @__PURE__ */ element("button", { type: "button", onClick: handleLogout, className: "btn-secondary btn-sm" }, /* @__PURE__ */ element(LogOutIcon, { className: "h-4 w-4", "aria-hidden": "true" }), "Logout")))), /* @__PURE__ */ element("div", { className: "lg:grid lg:grid-cols-[220px_1fr]" }, /* @__PURE__ */ element("nav", { "aria-label": "Admin sections", className: "border-b border-line bg-white lg:min-h-[calc(100vh-4rem)] lg:border-b-0 lg:border-r" }, /* @__PURE__ */ element("ul", { className: "flex gap-1 overflow-x-auto p-3 lg:flex-col" }, tabs.map((t) => {
      const active = t.id === tab;
      return /* @__PURE__ */ element("li", { key: t.id }, /* @__PURE__ */ element(
        "button",
        {
          type: "button",
          onClick: () => setTab(t.id),
          "aria-current": active ? "page" : void 0,
          className: `flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${active ? "bg-brand-50 text-brand-700" : "text-navy/80 hover:bg-surface hover:text-navy"}`
        },
        /* @__PURE__ */ element(t.icon, { className: "h-4 w-4", "aria-hidden": "true" }),
        /* @__PURE__ */ element("span", { className: "flex-1 text-left" }, t.label),
        t.id === "orders" && pendingOrders > 0 && /* @__PURE__ */ element("span", { className: "rounded-full bg-warning px-1.5 text-[11px] font-bold text-white" }, pendingOrders)
      ));
    }))), /* @__PURE__ */ element("main", { className: "min-w-0 p-4 sm:p-6 lg:p-8" }, /* @__PURE__ */ element("p", { className: "mb-6 rounded-lg border border-line bg-white px-4 py-2.5 text-xs text-muted" }, "Demo admin \xB7 All changes are saved in this browser (localStorage) and appear in the storefront immediately."), tab === "overview" && /* @__PURE__ */ element(AdminOverview, { onNavigate: setTab }), tab === "products" && /* @__PURE__ */ element(ProductsManager, null), tab === "offers" && /* @__PURE__ */ element(OffersManager, null), tab === "orders" && /* @__PURE__ */ element(OrdersManager, null), tab === "content" && /* @__PURE__ */ element(ContentEditor, null))));
  }

  // original/src/pages/NotFound.tsx
  function NotFound() {
    return /* @__PURE__ */ element("div", { className: "container-page py-16" }, /* @__PURE__ */ element(
      EmptyState,
      {
        icon: CompassIcon,
        title: "Page not found",
        description: "The page you're looking for doesn't exist or has moved.",
        action: /* @__PURE__ */ element(Link, { to: "/", className: "btn-primary" }, "Back to home")
      }
    ));
  }

  // converter/entry.js
  function Pages() {
    const path = useLocation().pathname;
    if (path === "/admin") return element(RequireAdmin, {}, element(AdminDashboard, {}));
    const pages = { "/": Home, "/shop": Shop, "/offers": Offers, "/about": About, "/cart": Cart, "/checkout": Checkout, "/admin/login": AdminLogin };
    const Page = pages[path] || (path.startsWith("/product/") ? ProductDetails : path.startsWith("/order/") ? OrderConfirmation : NotFound);
    setOutlet(element(Page, {}));
    return element(StorefrontLayout, {});
  }
  function App() {
    return element(StoreProvider, {}, element(CartProvider, {}, element(AuthProvider, {}, element(ScrollToTop, {}), element(Pages, {}))));
  }
  mount(App, document.getElementById("app"));
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href="#main"]');
    if (a) {
      e.preventDefault();
      const main = document.getElementById("main");
      main?.setAttribute("tabindex", "-1");
      main?.focus();
      main?.scrollIntoView();
    }
  });
})();
