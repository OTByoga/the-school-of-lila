/**
 * The School of Lila — Shared Cross-App Header Web Component (<lila-header>)
 *
 * Edit LILA_NAV_ITEMS below and run `firebase deploy --only hosting` to update
 * the top navigation bar simultaneously across Home, Shala, Studio, Looper, Profile,
 * and any future spaces.
 *
 * Usage in any HTML or React page:
 *   <script src="/core/lila-nav.js" defer></script>
 *   <lila-header>
 *     <!-- Optional app-specific right-side controls -->
 *     <button slot="actions" type="button">...</button>
 *   </lila-header>
 *
 * Optional attributes:
 *   - theme="light" | "dark"     (default: "light")
 *   - width="contained" | "full" (default: "contained" = 1120px max-width)
 *   - sticky="true" | "false"    (default: "true")
 *   - compact="true" | "false"   (default: "false"; slimmer row when paired with an app topbar)
 *   - active="shala" | "studio" | "looper" | "profile" (optional preview override)
 *   - allow-iframe="true"        (keep visible inside same-origin iframes; auto-hidden by default)
 *
 * CSS custom property overrides (set on `lila-header` in your app CSS):
 *   --lila-bg, --lila-border, --lila-ink, --lila-muted, --lila-accent, --lila-max-width, --lila-z-index
 *
 * Exposed root CSS variable:
 *   --lila-header-height (set on <html> so sticky app sub-bars can use `top: var(--lila-header-height, 0px)`)
 *
 * Optional navigation guard (e.g., prevent accidental mid-class leave during live audio):
 *   1) Listen for cancelable `lila-navigate` event on <lila-header> or document and call `e.preventDefault()`, OR
 *   2) Assign `headerEl.beforeNavigate = ({ href, key, label, isBrand }) => boolean | Promise<boolean>`.
 */
(function () {
    if (typeof window === "undefined" || !window.customElements) return;
    if (window.customElements.get("lila-header")) return;

    const BRAND_NAME = "The School of Lila";
    const BRAND_HREF = "/";

    const LILA_NAV_ITEMS = [
        { key: "shala", label: "Shala", href: "/shala/", match: /^\/shala(\/|$)/i },
        { key: "studio", label: "Studio", href: "/studio/", match: /^\/studio(\/|$)/i },
        { key: "looper", label: "Looper", href: "/looper/", match: /^\/looper(\/|$)/i },
        { key: "profile", label: "Profile", href: "/profile/", match: /^\/profile(\/|$)/i }
    ];

    const STYLES = `
    :host {
      display: block;
      position: sticky;
      top: 0;
      z-index: var(--lila-z-index, 40);
      font-family: "Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      -webkit-font-smoothing: antialiased;
    }

    :host([hidden]) {
      display: none;
    }

    :host([sticky="false"]) {
      position: relative;
      top: auto;
    }

    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }

    header {
      --_bg: var(--lila-bg, rgba(247, 246, 242, 0.94));
      --_border: var(--lila-border, rgba(24, 26, 24, 0.11));
      --_ink: var(--lila-ink, #181a18);
      --_muted: var(--lila-muted, #5a625b);
      --_accent: var(--lila-accent, #2e4a3e);
      --_max-width: var(--lila-max-width, 1120px);
      padding-top: env(safe-area-inset-top, 0px);
      background: var(--_bg);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--_border);
    }

    :host([theme="dark"]) header {
      --_bg: var(--lila-bg, rgba(20, 22, 21, 0.94));
      --_border: var(--lila-border, rgba(232, 230, 223, 0.11));
      --_ink: var(--lila-ink, #e8e6df);
      --_muted: var(--lila-muted, #a5a39b);
      --_accent: var(--lila-accent, #c89d54);
    }

    :host([width="full"]) header {
      --_max-width: var(--lila-max-width, 100%);
    }

    .inner {
      max-width: var(--_max-width);
      margin: 0 auto;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px 24px;
      flex-wrap: nowrap;
    }

    :host([compact="true"]) .inner {
      padding: 6px 20px;
    }

    .brand {
      font-family: "Fraunces", Georgia, "Times New Roman", serif;
      font-size: 1.125rem;
      font-weight: 500;
      letter-spacing: -0.01em;
      line-height: 1.2;
      color: var(--_ink);
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
      padding: 6px 0;
    }

    :host([compact="true"]) .brand {
      font-size: 0.98rem;
      padding: 4px 0;
    }

    .brand:focus-visible,
    nav a:focus-visible {
      outline: 2px solid var(--_accent);
      outline-offset: 3px;
      border-radius: 4px;
    }

    nav {
      display: flex;
      align-items: center;
      gap: 20px;
      overflow-x: auto;
      scrollbar-width: none;
      -ms-overflow-style: none;
      min-width: 0;
    }

    nav::-webkit-scrollbar {
      display: none;
    }

    nav a {
      color: var(--_muted);
      text-decoration: none;
      font-size: 0.875rem;
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      min-height: 36px;
      display: inline-flex;
      align-items: center;
      padding: 4px 0;
      border-bottom: 1.5px solid transparent;
      transition: color 150ms ease, border-color 150ms ease;
    }

    :host([compact="true"]) nav a {
      min-height: 30px;
      font-size: 0.825rem;
      padding: 2px 0;
    }

    nav a:hover,
    nav a.active {
      color: var(--_ink);
      border-bottom-color: var(--_accent);
    }

    .actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      flex-shrink: 0;
    }

    @media (max-width: 639px) {
      .inner {
        flex-wrap: wrap;
        padding: 8px 16px;
        gap: 4px 12px;
      }

      :host([compact="true"]) .inner {
        padding: 4px 14px;
        gap: 2px 10px;
      }

      .brand {
        order: 1;
        font-size: 1.05rem;
      }

      :host([compact="true"]) .brand {
        font-size: 0.92rem;
      }

      .actions {
        order: 2;
        margin-left: auto;
      }

      nav {
        order: 3;
        flex-basis: 100%;
        gap: 18px;
        padding-top: 2px;
        border-top: 1px solid var(--_border);
      }

      nav a {
        min-height: 40px;
        font-size: 0.88rem;
      }

      :host([compact="true"]) nav a {
        min-height: 34px;
        font-size: 0.84rem;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      nav a {
        transition: none;
      }
    }
  `;

    function setRootHeightVar(px) {
        try {
            document.documentElement.style.setProperty(
                "--lila-header-height",
                px > 0 ? `${Math.round(px)}px` : "0px"
            );
        } catch {
            // Ignore in non-DOM environments
        }
    }

    class LilaHeader extends HTMLElement {
        static get observedAttributes() {
            return ["active", "sticky", "compact"];
        }

        constructor() {
            super();
            this._shadow = this.attachShadow({ mode: "open" });
            this._links = [];
            this._headerEl = null;
            this._resizeObserver = null;
            this._onWindowResize = () => this._syncHeightVar();
            this.beforeNavigate = null;
            this._render();
        }

        connectedCallback() {
            if (this.getAttribute("allow-iframe") !== "true") {
                try {
                    if (
                        window.self !== window.top &&
                        window.parent.location.origin === window.location.origin
                    ) {
                        this.hidden = true;
                        setRootHeightVar(0);
                        return;
                    }
                } catch {
                    // Cross-origin preview iframe (e.g., AI Studio) — keep header visible.
                }
            }

            this._syncActiveLink();
            this._startHeightTracking();
        }

        disconnectedCallback() {
            this._stopHeightTracking();
            setRootHeightVar(0);
        }

        attributeChangedCallback(name) {
            if (name === "active") {
                this._syncActiveLink();
            } else if (name === "sticky" || name === "compact") {
                this._syncHeightVar();
            }
        }

        _startHeightTracking() {
            this._syncHeightVar();
            if (typeof ResizeObserver !== "undefined" && this._headerEl) {
                this._resizeObserver = new ResizeObserver(() => this._syncHeightVar());
                this._resizeObserver.observe(this._headerEl);
            } else {
                window.addEventListener("resize", this._onWindowResize, { passive: true });
            }
        }

        _stopHeightTracking() {
            if (this._resizeObserver) {
                this._resizeObserver.disconnect();
                this._resizeObserver = null;
            }
            window.removeEventListener("resize", this._onWindowResize);
        }

        _syncHeightVar() {
            if (this.hidden || this.getAttribute("sticky") === "false") {
                setRootHeightVar(0);
                return;
            }
            const height = this._headerEl ? this._headerEl.getBoundingClientRect().height : 0;
            setRootHeightVar(height);
        }

        _resolveActiveKey() {
            const pathname = (window.location && window.location.pathname) || "/";
            for (const item of LILA_NAV_ITEMS) {
                if (item.match.test(pathname)) return item.key;
            }
            const override = (this.getAttribute("active") || "").trim().toLowerCase();
            return override || "";
        }

        _syncActiveLink() {
            const activeKey = this._resolveActiveKey();
            this._links.forEach(({ key, el }) => {
                const isActive = key === activeKey;
                el.classList.toggle("active", isActive);
                if (isActive) {
                    el.setAttribute("aria-current", "page");
                } else {
                    el.removeAttribute("aria-current");
                }
            });
        }

        _handleLinkClick(event, meta) {
            // Allow browser defaults for new-tab / modifier / non-primary clicks
            if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
            ) {
                return;
            }

            // Skip navigation guard when clicking the already-active section link
            if (!meta.isBrand && meta.key === this._resolveActiveKey()) {
                return;
            }

            // 1) Cancelable DOM event (`lila-navigate`)
            const navEvent = new CustomEvent("lila-navigate", {
                bubbles: true,
                composed: true,
                cancelable: true,
                detail: meta
            });
            const allowedByEvent = this.dispatchEvent(navEvent);
            if (!allowedByEvent) {
                event.preventDefault();
                return;
            }

            // 2) Optional sync/async callback hook (`headerEl.beforeNavigate`)
            const hook =
                typeof this.beforeNavigate === "function"
                    ? this.beforeNavigate
                    : typeof window.lilaHeaderBeforeNavigate === "function"
                        ? window.lilaHeaderBeforeNavigate
                        : null;

            if (hook) {
                event.preventDefault();
                Promise.resolve(hook(meta))
                    .then((proceed) => {
                        if (proceed !== false) {
                            window.location.assign(meta.href);
                        }
                    })
                    .catch(() => {
                        // Keep user safely on current page if guard rejects
                    });
            }
        }

        _render() {
            const style = document.createElement("style");
            style.textContent = STYLES;

            const header = document.createElement("header");
            this._headerEl = header;

            const inner = document.createElement("div");
            inner.className = "inner";

            const brand = document.createElement("a");
            brand.className = "brand";
            brand.href = BRAND_HREF;
            brand.textContent = BRAND_NAME;
            brand.addEventListener("click", (e) =>
                this._handleLinkClick(e, {
                    key: "home",
                    label: BRAND_NAME,
                    href: BRAND_HREF,
                    isBrand: true
                })
            );

            const nav = document.createElement("nav");
            nav.setAttribute("aria-label", "The School of Lila navigation");

            this._links = LILA_NAV_ITEMS.map((item) => {
                const a = document.createElement("a");
                a.href = item.href;
                a.textContent = item.label;
                a.addEventListener("click", (e) =>
                    this._handleLinkClick(e, {
                        key: item.key,
                        label: item.label,
                        href: item.href,
                        isBrand: false
                    })
                );
                nav.appendChild(a);
                return { key: item.key, el: a };
            });

            const actions = document.createElement("div");
            actions.className = "actions";
            const slot = document.createElement("slot");
            slot.name = "actions";
            actions.appendChild(slot);

            inner.appendChild(brand);
            inner.appendChild(nav);
            inner.appendChild(actions);
            header.appendChild(inner);

            this._shadow.textContent = "";
            this._shadow.appendChild(style);
            this._shadow.appendChild(header);
            this._syncActiveLink();
        }
    }

    window.customElements.define("lila-header", LilaHeader);
})();
