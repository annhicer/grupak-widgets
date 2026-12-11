(function () {
    "use strict";

    var productionBaseURL = "https://grupak-widgets.pages.dev/widgets/footer";
    var isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.protocol === "file:";
    var baseURL = isLocalhost ? "widgets/footer" : productionBaseURL;
    var assetVersion = "20261211-footer-v5";
    var logoURL = isLocalhost
        ? "widgets/productos-interactivos/logoGrupak.svg"
        : "https://grupak-widgets.pages.dev/widgets/productos-interactivos/logoGrupak.svg";

    ensureStyles();
    mountWidget();

    function ensureStyles() {
        if (document.getElementById("gpk-footer-styles")) return;
        var link = document.createElement("link");
        link.id = "gpk-footer-styles";
        link.rel = "stylesheet";
        link.href = baseURL + "/footer.css?v=" + assetVersion;
        document.head.appendChild(link);
    }

    function mountWidget() {
        var root = document.getElementById("gpk-footer-root");

        var isEn = (
            (root && (root.getAttribute("data-lang") || (root.dataset && root.dataset.lang))) ||
            (/^\/en(\/|$)/i.test(window.location.pathname) ? "en" : "es")
        ).toLowerCase() === "en";

        var htmlFile = isEn ? "/footer-en.html" : "/footer.html";

        if (root) {
            fetch(baseURL + htmlFile + "?v=" + assetVersion)
                .then(function (res) {
                    if (!res.ok) throw new Error("Error loading footer HTML");
                    return res.text();
                })
                .then(function (html) {
                    root.innerHTML = html;
                    initFooter(root.querySelector("#gpk-footer"));
                })
                .catch(function (err) {
                    console.error("[gpk-footer]", err);
                });
            return;
        }

        initFooter(document.getElementById("gpk-footer"));
    }

    function initFooter(footer) {
        if (!footer || footer.dataset.gpkReady === "true") return;
        footer.dataset.gpkReady = "true";

        var logo = footer.querySelector("[data-gpk-footer-logo]");
        if (logo && !logo.getAttribute("src")) {
            logo.src = logoURL;
        }

        var newsletterPhoto = footer.querySelector("[data-gpk-newsletter-photo]");
        if (newsletterPhoto) {
            newsletterPhoto.src = baseURL + "/bg%20newsletter.webp?v=" + assetVersion;
        }

        var newsletterPeople = footer.querySelector("[data-gpk-newsletter-people]");
        if (newsletterPeople) {
            newsletterPeople.src = baseURL + "/newsletter-people.png?v=" + assetVersion;
        }

        bindNewsletter(footer);
        bindProductLinks(footer);
        bindFormLinks(footer);
        bindLocationLinks(footer);
    }

    function bindNewsletter(footer) {
        var form = footer.querySelector("[data-gpk-newsletter-form]");
        var status = footer.querySelector("[data-gpk-newsletter-status]");
        if (!form || !status) return;

        var root = document.getElementById("gpk-footer-root");
        var isEn = (
            (root && (root.getAttribute("data-lang") || (root.dataset && root.dataset.lang))) ||
            (/^\/en(\/|$)/i.test(window.location.pathname) ? "en" : "es")
        ).toLowerCase() === "en";

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            var email = form.elements.email;

            if (!email || !email.validity.valid) {
                status.textContent = isEn ? "Please enter a valid email address." : "Ingresa un correo electrónico válido.";
                status.dataset.state = "error";
                if (email) email.focus();
                return;
            }

            status.textContent = isEn ? "Thank you. Your email has been registered." : "Gracias. Tu correo quedó registrado.";
            status.dataset.state = "success";
            form.reset();
        });
    }

    function bindProductLinks(footer) {
        footer.querySelectorAll('[data-gpk-action="product"]').forEach(function (link) {
            link.addEventListener("click", function (event) {
                var rawSlide = link.getAttribute("data-gpk-slide");
                if (!rawSlide || !hasProductsWidget()) return;
                var parsed = parseInt(rawSlide, 10);
                var slide = String(parsed) === rawSlide ? parsed : rawSlide;

                event.preventDefault();
                goToProductSlide(slide);
            });
        });
    }

    function hasProductsWidget() {
        return typeof (window.gpkGoToProductsSection || window.gpkGoToProductsSlide) === "function" ||
            !!(document.getElementById("gpk-ps-widget-root") || document.getElementById("gpk-ps-widget") || document.getElementById("gpk-products-widget-root"));
    }

    function goToProductSlide(slide) {
        var navFunc = window.gpkGoToProductsSection || window.gpkGoToProductsSlide;
        if (typeof navFunc === "function") {
            navFunc(slide);
            return;
        }

        try {
            window.sessionStorage.setItem("gpkPendingProductSlide", String(slide));
        } catch (err) {
            console.warn("[gpk-footer] Could not store pending product slide", err);
        }

        var productsWidget = document.getElementById("gpk-products-widget") || document.getElementById("gpk-products-widget-root");
        if (productsWidget) {
            productsWidget.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }

        var root = document.getElementById("gpk-footer-root");
        var isEn = (
            (root && (root.getAttribute("data-lang") || (root.dataset && root.dataset.lang))) ||
            (/^\/en(\/|$)/i.test(window.location.pathname) ? "en" : "es")
        ).toLowerCase() === "en";

        window.location.href = isEn ? "/en/home#productos" : "/#productos";
    }

    function bindFormLinks(footer) {
        footer.querySelectorAll('[data-gpk-action="form"]').forEach(function (link) {
            link.addEventListener("click", function (event) {
                var targetTab = link.getAttribute("data-gpk-form") || "contacto";
                if (typeof window.gpkOpenFormulario === "function") {
                    event.preventDefault();
                    window.gpkOpenFormulario(targetTab);
                }
            });
        });
    }

    function bindLocationLinks(footer) {
        footer.querySelectorAll('[data-gpk-action="location"]').forEach(function (link) {
            link.addEventListener("click", function (event) {
                var filterId = link.getAttribute("data-gpk-filter") || "all";
                if (typeof window.gpkSetLocationsFilter === "function") {
                    event.preventDefault();
                    window.gpkSetLocationsFilter(filterId);
                    
                    var locationsWidget = document.getElementById("gpk-locations-map-widget") || document.getElementById("gpk-locations-widget-root");
                    if (locationsWidget) {
                        locationsWidget.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                }
            });
        });
    }

    window.addEventListener("gpkProductsReady", function () {
        var pending = null;
        try {
            pending = window.sessionStorage.getItem("gpkPendingProductSlide");
            window.sessionStorage.removeItem("gpkPendingProductSlide");
        } catch (err) {
            pending = null;
        }

        if (pending !== null) {
            var navFunc = window.gpkGoToProductsSection || window.gpkGoToProductsSlide;
            if (typeof navFunc === "function") {
                var parsed = parseInt(pending, 10);
                var slide = String(parsed) === pending ? parsed : pending;
                navFunc(slide);
            }
        }
    });

    var productSlides = { papel: 2, laminas: 4, cajas: 7, "impresion-digital": 9, grabados: 10, energia: 14 };

    function requestedProductSlide() {
        var key = new URLSearchParams(window.location.search).get("producto");
        if (!key) {
            var match = /^#productos-(.+)$/.exec(window.location.hash);
            key = match && match[1];
        }
        return key && Object.prototype.hasOwnProperty.call(productSlides, key) ? productSlides[key] : null;
    }

    var requestedSlide = requestedProductSlide();
    if (requestedSlide !== null) {
        if (typeof (window.gpkGoToProductsSection || window.gpkGoToProductsSlide) === "function") {
            goToProductSlide(requestedSlide);
        } else {
            try {
                window.sessionStorage.setItem("gpkPendingProductSlide", String(requestedSlide));
            } catch (err) {
                console.warn("[gpk-footer] Could not store requested product slide", err);
            }
        }
    }

    function initProductFaqAccordion() {
        var items = document.querySelectorAll(".gpk-prod-faq-item");
        if (!items || !items.length) return;

        if (!document.getElementById("gpk-prod-faq-mobile-style")) {
            var style = document.createElement("style");
            style.id = "gpk-prod-faq-mobile-style";
            style.textContent =
                "@media (max-width: 767px) {" +
                ".gpk-prod-faq-item { cursor: pointer; padding: 14px 16px !important; }" +
                ".gpk-prod-faq-item .gpk-prod-faq-q { display: flex !important; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 0 !important; user-select: none; }" +
                ".gpk-prod-faq-item .gpk-prod-faq-q::after { content: ''; flex: 0 0 9px; width: 9px; height: 9px; border-right: 2px solid #589328; border-bottom: 2px solid #589328; transform: rotate(45deg); transition: transform 200ms ease; margin-top: -3px; }" +
                ".gpk-prod-faq-item.is-open .gpk-prod-faq-q::after { transform: rotate(-135deg); margin-top: 3px; }" +
                ".gpk-prod-faq-item .gpk-prod-faq-a { display: none !important; margin-top: 10px !important; padding-top: 10px; border-top: 1px dashed #d8d8d8; }" +
                ".gpk-prod-faq-item.is-open .gpk-prod-faq-a { display: block !important; }" +
                "}";
            document.head.appendChild(style);
        }

        items.forEach(function (item) {
            if (item.dataset.gpkFaqReady === "true") return;
            item.dataset.gpkFaqReady = "true";
            var q = item.querySelector(".gpk-prod-faq-q");
            if (!q) return;
            q.setAttribute("role", "button");
            q.setAttribute("tabindex", "0");
            q.setAttribute("aria-expanded", "false");

            function toggle() {
                if (window.innerWidth > 767) return;
                var willOpen = !item.classList.contains("is-open");
                items.forEach(function (other) {
                    if (other !== item) {
                        other.classList.remove("is-open");
                        var oq = other.querySelector(".gpk-prod-faq-q");
                        if (oq) oq.setAttribute("aria-expanded", "false");
                    }
                });
                item.classList.toggle("is-open", willOpen);
                q.setAttribute("aria-expanded", willOpen ? "true" : "false");
            }

            item.addEventListener("click", function (ev) {
                if (window.innerWidth > 767) return;
                if (ev.target && ev.target.closest && ev.target.closest("a")) return;
                toggle();
            });

            q.addEventListener("keydown", function (ev) {
                if (ev.key === "Enter" || ev.key === " ") {
                    if (window.innerWidth > 767) return;
                    ev.preventDefault();
                    toggle();
                }
            });
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initProductFaqAccordion);
    } else {
        initProductFaqAccordion();
    }
})();
