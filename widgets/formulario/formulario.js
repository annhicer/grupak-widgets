(function () {
    "use strict";

    var isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1" ||
        window.location.protocol === "file:";

    var isDirectFile = isLocalhost && (window.location.pathname.indexOf("widgets/formulario") >= 0 || window.location.pathname.indexOf("formulario.html") >= 0);
    var baseURL = isLocalhost
        ? (isDirectFile ? "." : "widgets/formulario")
        : "https://grupak-widgets.pages.dev/widgets/formulario";

    var WEBHOOK_URL = "https://grupak-forms-api.jorge-1d8.workers.dev/api/submissions";
    var ASSET_VERSION = "20261210-v2";
    var isEnglish = false;
    var formLoadedAt = Date.now();
    var WHATSAPP_CONSENT_TEXT = "Acepto recibir mensajes de WhatsApp de Grupak relacionados con mi solicitud de cotización y entiendo que puedo solicitar dejar de recibirlos.";
    var WHATSAPP_CONSENT_TEXT_EN = "I agree to receive WhatsApp messages from Grupak regarding my quote request and understand I can opt out at any time.";

    var MX_STATES = "Aguascalientes,Baja California,Baja California Sur,Campeche,Chiapas,Chihuahua,Ciudad de México,Coahuila,Colima,Durango,Estado de México,Guanajuato,Guerrero,Hidalgo,Jalisco,Michoacán,Morelos,Nayarit,Nuevo León,Oaxaca,Puebla,Querétaro,Quintana Roo,San Luis Potosí,Sinaloa,Sonora,Tabasco,Tamaulipas,Tlaxcala,Veracruz,Yucatán,Zacatecas".split(",");
    var US_STATES = "Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming".split(",");

    var MINIMUMS_NOTE = "Atendemos principalmente el centro de México. Pedido mínimo: 5,000 piezas por modelo en cajas y empaques, o volúmenes industriales en rollos de papel y lámina.";
    var MINIMUMS_NOTE_EN = "We primarily serve central Mexico. Minimum order: 5,000 units per model for corrugated boxes, or industrial volumes for paper rolls and sheets.";

    var PRODUCT_SPECS_EN = {
        papel: {
            label: "Paper rolls",
            title: "Paper specifications",
            note: true,
            fields: [
                field("select", "papel_tipo", "Paper type", ["Recycled Kraft", "Liner", "Medium", "Other"]),
                field("text", "papel_gramaje", "Basis weight required (g/m²)"),
                field("number", "papel_toneladas", "Estimated volume in metric tons *", null, true),
                field("text", "papel_uso_final", "End use of paper"),
                field("textarea", "papel_comentarios", "Additional comments", null, false, "full")
            ]
        },
        lamina: {
            label: "Corrugated sheets",
            title: "Corrugated sheet specifications",
            note: true,
            fields: [
                field("select", "lamina_tipo_corrugado", "Corrugation type", ["Single wall", "Double wall", "Other"]),
                field("select", "lamina_flauta", "Flute profile", ["B", "C", "E", "BC", "Other"]),
                field("text", "lamina_ancho", "Required width"),
                field("select", "lamina_resistencia", "Strength rating", ["ECT", "Mullen", "Other"]),
                field("number", "lamina_toneladas", "Estimated volume in metric tons *", null, true),
                field("textarea", "lamina_comentarios", "Additional comments", null, false, "full")
            ]
        },
        cajas: {
            label: "Corrugated boxes",
            title: "Box specifications",
            note: true,
            fields: [
                field("select", "cajas_tipo", "Box style", ["Regular slotted (RSC)", "Die-cut", "Tray", "Other"]),
                field("select", "cajas_color_liner", "Liner color", ["Kraft", "White", "Other"]),
                field("select", "cajas_flauta", "Flute profile", ["B", "C", "E", "BC", "Other"]),
                field("select", "cajas_numero_tintas", "Number of print colors", ["1", "2", "3", "4 or more"]),
                field("text", "cajas_largo_cm", "Length (cm)", null, false, "third"),
                field("text", "cajas_ancho_cm", "Width (cm)", null, false, "third"),
                field("text", "cajas_alto_cm", "Height (cm)", null, false, "third"),
                field("number", "cajas_toneladas", "Estimated volume in metric tons *", null, true),
                field("text", "cajas_uso", "End use / product to be packaged"),
                field("textarea", "cajas_comentarios", "Additional comments", null, false, "full")
            ]
        },
        grabado: {
            label: "Flexo & engraving",
            title: "Flexo & engraving specifications",
            note: true,
            fields: [
                field("text", "grabado_sustrato", "Substrate type"),
                field("select", "grabado_arte_listo", "Do you have ready-to-print artwork?", ["Yes", "No", "In progress"]),
                field("text", "grabado_numero_tintas", "Number of print colors"),
                field("text", "grabado_tiraje", "Estimated run quantity / impressions"),
                field("file", "grabado_archivo", "Upload file (pdf, docx, reference)", null, false, "full"),
                field("text", "grabado_formatos", "Accepted formats: ai, pdf, png, jpg", null, false, "full", true),
                field("textarea", "grabado_comentarios", "Additional comments", null, false, "full")
            ]
        }
    };

    var PRODUCT_SPECS = {
        papel: {
            label: "Rollos de papel",
            title: "Especificaciones de papel",
            note: true,
            fields: [
                field("select", "papel_tipo", "Tipo de papel", ["Kraft reciclado", "Liner", "Medium", "Otro"]),
                field("text", "papel_gramaje", "Gramaje requerido (gr/m2)"),
                field("number", "papel_toneladas", "Cantidad estimada en toneladas *", null, true),
                field("text", "papel_uso_final", "Uso final del papel"),
                field("textarea", "papel_comentarios", "Comentarios adicionales", null, false, "full")
            ]
        },
        lamina: {
            label: "Lámina de cartón corrugado",
            title: "Especificaciones de lámina",
            note: true,
            fields: [
                field("select", "lamina_tipo_corrugado", "Tipo de corrugado", ["Sencillo", "Doble", "Otro"]),
                field("select", "lamina_flauta", "Flauta preferida", ["B", "C", "E", "BC", "Otra"]),
                field("text", "lamina_ancho", "Ancho requerido"),
                field("select", "lamina_resistencia", "Resistencia requerida", ["ECT", "Mullen", "Otra"]),
                field("number", "lamina_toneladas", "Cantidad estimada en toneladas *", null, true),
                field("textarea", "lamina_comentarios", "Comentarios adicionales", null, false, "full")
            ]
        },
        cajas: {
            label: "Cajas de cartón corrugado",
            title: "Especificaciones de cajas",
            note: true,
            fields: [
                field("select", "cajas_tipo", "Tipo de caja", ["Regular ranurada", "Suajada", "Charola", "Otro"]),
                field("select", "cajas_color_liner", "Color de liner", ["Kraft", "Blanco", "Otro"]),
                field("select", "cajas_flauta", "Flauta", ["B", "C", "E", "BC", "Otra"]),
                field("select", "cajas_numero_tintas", "Número de tintas", ["1", "2", "3", "4 o más"]),
                field("text", "cajas_largo_cm", "Largo (cm)", null, false, "third"),
                field("text", "cajas_ancho_cm", "Ancho (cm)", null, false, "third"),
                field("text", "cajas_alto_cm", "Alto (cm)", null, false, "third"),
                field("number", "cajas_toneladas", "Cantidad estimada en toneladas *", null, true),
                field("text", "cajas_uso", "Uso / producto que se va a empacar"),
                field("textarea", "cajas_comentarios", "Comentarios adicionales", null, false, "full")
            ]
        },
        grabado: {
            label: "Grabado y flexografía",
            title: "Especificaciones de grabado",
            note: true,
            fields: [
                field("text", "grabado_sustrato", "Tipo de sustrato"),
                field("select", "grabado_arte_listo", "¿Cuentas con arte listo?", ["Sí", "No", "En proceso"]),
                field("text", "grabado_numero_tintas", "Número de tintas"),
                field("text", "grabado_tiraje", "Cantidad estimada de piezas o tiraje"),
                field("file", "grabado_archivo", "Subir archivo (pdf, docx, referencia)", null, false, "full"),
                field("text", "grabado_formatos", "Formato aceptado: ai, pdf, png, jpg", null, false, "full", true),
                field("textarea", "grabado_comentarios", "Comentarios adicionales", null, false, "full")
            ]
        },
    };

    function field(type, name, label, options, required, width, readonly, placeholder) {
        return {
            type: type,
            name: name,
            label: label,
            options: options || [],
            required: !!required,
            width: width || "",
            readonly: !!readonly,
            placeholder: placeholder || ""
        };
    }

    ensureStyles();
    mountWidget();

    function ensureStyles() {
        if (document.getElementById("gpk-formulario-styles")) return;
        var link = document.createElement("link");
        link.id = "gpk-formulario-styles";
        link.rel = "stylesheet";
        link.href = baseURL + "/formulario.css?v=" + ASSET_VERSION;
        document.head.appendChild(link);
    }

    function mountWidget() {
        var root =
            document.getElementById("gpk-formulario-widget-root") ||
            document.getElementById("grupak-formulario-root");

        if (root) {
            isEnglish = (root && root.getAttribute("data-lang") === "en") || window.location.pathname.includes("/en/");
            var existingWidget = root.querySelector("#gpk-formulario-widget");
            if (existingWidget) {
                initWidget(existingWidget);
                return;
            }

            var templateFile = isEnglish ? "formulario-en.html" : "formulario.html";
            fetch(baseURL + "/" + templateFile + "?v=" + ASSET_VERSION)
                .then(function (res) {
                    if (!res.ok) throw new Error("Error loading Formulario widget HTML");
                    return res.text();
                })
                .then(function (html) {
                    root.innerHTML = html;
                    initWidget(root.querySelector("#gpk-formulario-widget"));
                })
                .catch(function (err) {
                    console.error("[gpk-formulario]", err);
                });
            return;
        }

        var directWidget = document.getElementById("gpk-formulario-widget");
        if (directWidget) {
            isEnglish = (directWidget && directWidget.getAttribute("data-lang") === "en") || window.location.pathname.includes("/en/");
            initWidget(directWidget);
        }
    }

    function initWidget(widget) {
        if (!widget || widget.dataset.gpkReady === "true") return;
        widget.dataset.gpkReady = "true";

        bindTabs(widget);
        exposePublicApi(widget);
        bindProducts(widget);
        widget.querySelectorAll(".gpk-form-panel").forEach(function (form) {
            bindCountryState(form);
            bindSubmit(form);
        });
        openRequestedTab(widget);
    }

    function bindTabs(widget) {
        var tabs = widget.querySelectorAll(".gpk-form-tab");

        tabs.forEach(function (tab) {
            tab.addEventListener("click", function () {
                var target = tab.getAttribute("data-gpk-tab");
                selectTab(widget, target, true);
            });
        });
    }

    function selectTab(widget, target, shouldScroll) {
        var tabs = widget.querySelectorAll(".gpk-form-tab");
        var panels = widget.querySelectorAll(".gpk-form-panel");
        var found = false;

        tabs.forEach(function (item) {
            var active = item.getAttribute("data-gpk-tab") === target;
            found = found || active;
            item.classList.toggle("is-active", active);
            item.setAttribute("aria-selected", active ? "true" : "false");
        });

        if (!found) return false;

        var tabsContainer = widget.querySelector(".gpk-form-tabs");
        if (tabsContainer) tabsContainer.classList.add("has-selection");

        var activePanel = null;
        panels.forEach(function (panel) {
            var active = panel.getAttribute("data-gpk-panel") === target;
            panel.classList.toggle("is-active", active);
            if (active) activePanel = panel;
        });

        if (shouldScroll && activePanel) {
            activePanel.scrollIntoView({ behavior: "smooth", block: "start" });
        }

        return true;
    }

    function exposePublicApi(widget) {
        window.gpkOpenFormulario = function (target) {
            return selectTab(widget, target || "contacto", true);
        };
    }

    function openRequestedTab(widget) {
        var params = new URLSearchParams(window.location.search);
        var target = params.get("gpkForm");
        var productoParam = (params.get("producto") || params.get("product") || "").trim().toLowerCase();
        var productAlias = {
            lamina: "lamina",
            laminas: "lamina",
            sheets: "lamina",
            papel: "papel",
            paper: "papel",
            cajas: "cajas",
            boxes: "cajas",
            grabado: "grabado",
            grabados: "grabado",
            tooling: "grabado"
        };
        var resolvedProduct = productAlias[productoParam] || "";

        if (!target && resolvedProduct) {
            target = "contacto";
        }

        if (!target && window.location.hash) {
            var hash = window.location.hash.replace("#", "");
            if (hash === "proveeduria" || hash === "proveedor") {
                target = "proveedor";
            } else if (hash === "ventas" || hash === "contacto") {
                target = "contacto";
            }
        }

        if (target) {
            selectTab(widget, target, false);
        }

        if (resolvedProduct) {
            var radio = widget.querySelector('[data-gpk-form="contacto"] input[name="producto_interes"][value="' + resolvedProduct + '"]');
            if (radio) {
                radio.checked = true;
                radio.dispatchEvent(new Event("change", { bubbles: true }));
            }
        }
    }

    function bindProducts(widget) {
        var form = widget.querySelector('[data-gpk-form="contacto"]');
        var grid = form && form.querySelector("[data-product-grid]");
        var spec = form && form.querySelector("[data-product-spec]");
        if (!form || !grid || !spec) return;

        function adjustPosition() {
            var checkedRadio = grid.querySelector('input[name="producto_interes"]:checked');
            if (!checkedRadio) return;
            var card = checkedRadio.closest(".gpk-product-card");
            if (window.innerWidth <= 719) {
                if (card && card.nextSibling !== spec) {
                    card.parentNode.insertBefore(spec, card.nextSibling);
                }
            } else {
                if (grid.nextSibling !== spec) {
                    grid.parentNode.insertBefore(spec, grid.nextSibling);
                }
            }
        }

        grid.addEventListener("change", function (event) {
            var radio = event.target;
            if (!radio || radio.type !== "radio") return;

            grid.querySelectorAll(".gpk-product-card").forEach(function (card) {
                card.classList.toggle("is-selected", card.contains(radio));
            });

            adjustPosition();
            renderProductSpec(spec, radio.value);
        });

        window.addEventListener("resize", adjustPosition);
    }

    function renderProductSpec(container, key) {
        var config = PRODUCT_SPECS[key];
        container.innerHTML = "";
        if (!config) return;

        var title = document.createElement("h3");
        title.className = "gpk-spec-title";
        title.textContent = config.title;
        container.appendChild(title);

        var hidden = document.createElement("input");
        hidden.type = "hidden";
        hidden.name = "producto_interes_nombre";
        hidden.value = config.label;
        container.appendChild(hidden);

        if (config.note) {
            var note = document.createElement("p");
            note.className = "gpk-spec-note";
            note.innerHTML = isEnglish ? "<strong>Important note on minimums:</strong> " + MINIMUMS_NOTE_EN : "<strong>Nota importante sobre minimos:</strong> " + MINIMUMS_NOTE;
            container.appendChild(note);
        }

        var grid = document.createElement("div");
        grid.className = "gpk-spec-grid";
        if (config.fields.some(function (item) { return item.width === "third"; })) {
            grid.classList.add("is-three");
        }

        config.fields.forEach(function (item) {
            grid.appendChild(createField(item));
        });

        if (config.portal) {
            var portalWrap = document.createElement("div");
            portalWrap.className = "gpk-field gpk-full";
            var portal = document.createElement("a");
            portal.className = "gpk-portal-link";
            portal.href = "/portal-clientes";
            portal.textContent = "Acceso a portal de clientes";
            portalWrap.appendChild(portal);
            grid.appendChild(portalWrap);
        }

        container.appendChild(grid);
    }

    function createField(config) {
        var wrap = document.createElement("div");
        wrap.className = "gpk-field";
        if (config.width === "full") wrap.classList.add("gpk-full");

        var id = "gpk-" + config.name;
        var label = document.createElement("label");
        label.setAttribute("for", id);
        label.textContent = config.label;
        wrap.appendChild(label);

        var input;
        if (config.type === "select") {
            input = document.createElement("select");
            var placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.disabled = true;
            placeholder.selected = true;
            placeholder.textContent = "Selecciona una opción";
            input.appendChild(placeholder);
            config.options.forEach(function (optionText) {
                var option = document.createElement("option");
                option.value = optionText;
                option.textContent = optionText;
                input.appendChild(option);
            });
        } else if (config.type === "textarea") {
            input = document.createElement("textarea");
        } else {
            input = document.createElement("input");
            input.type = config.type;
            if (config.type === "file") {
                input.accept = ".ai,.pdf,.png,.jpg,.jpeg,.doc,.docx";
            }
        }

        input.id = id;
        input.name = config.name;
        input.required = config.required;
        if (config.readonly) input.readOnly = true;
        if (config.placeholder) input.placeholder = config.placeholder;
        wrap.appendChild(input);

        return wrap;
    }

    function bindCountryState(form) {
        var country = form.querySelector('select[name="pais"]');
        var stateSelect = form.querySelector(".gpk-estado-select");
        var stateText = form.querySelector(".gpk-estado-text");
        var stateLabel = stateSelect && stateSelect.closest(".gpk-field") ? stateSelect.closest(".gpk-field").querySelector("label") : null;
        if (!country || !stateSelect || !stateText) return;

        function syncCountryState() {
            var val = country.value;
            var isMx = val === "México" || val === "Mexico";
            var isUs = val === "Estados Unidos" || val === "United States";

            if (isMx || isUs) {
                stateText.style.display = "none";
                stateText.disabled = true;
                stateText.required = false;
                stateText.name = "estado_texto";
                stateText.value = "";

                stateSelect.style.display = "block";
                stateSelect.disabled = false;
                stateSelect.required = true;
                stateSelect.name = "estado";
                if (stateLabel) stateLabel.textContent = isEnglish ? "State / Province *" : "Estado / Provincia *";
                fillStateOptions(stateSelect, isMx ? MX_STATES : US_STATES);
                return;
            }

            stateSelect.style.display = "none";
            stateSelect.disabled = true;
            stateSelect.required = false;
            stateSelect.name = "estado_select";

            stateText.style.display = "block";
            stateText.disabled = false;
            stateText.required = false;
            stateText.name = "estado";
            stateText.value = "";
            if (stateLabel) stateLabel.textContent = isEnglish ? "State / Province" : "Estado / Provincia";
        }

        country.addEventListener("change", syncCountryState);
    }

    function fillStateOptions(select, list) {
        select.innerHTML = "";
        var placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.disabled = true;
        placeholder.selected = true;
        placeholder.textContent = "Selecciona una opción";
        select.appendChild(placeholder);

        list.forEach(function (state) {
            var option = document.createElement("option");
            option.value = state;
            option.textContent = state;
            select.appendChild(option);
        });
    }

    function resetDynamicState(form) {
        form.querySelectorAll(".gpk-product-card").forEach(function (card) {
            card.classList.remove("is-selected");
        });
        var spec = form.querySelector("[data-product-spec]");
        if (spec) spec.innerHTML = "";

        var stateSelect = form.querySelector(".gpk-estado-select");
        var stateText = form.querySelector(".gpk-estado-text");
        if (stateSelect) {
            stateSelect.style.display = "block";
            stateSelect.disabled = false;
            stateSelect.required = true;
            stateSelect.name = "estado";
            fillStateOptions(stateSelect, []);
        }
        if (stateText) {
            stateText.style.display = "none";
            stateText.disabled = true;
            stateText.required = false;
            stateText.name = "estado_texto";
            stateText.value = "";
        }
    }

    function fieldValue(form, name) {
        var el = form.querySelector('[name="' + name + '"]');
        return el ? el.value.trim() : "";
    }

    function getPersistedUtms() {
        var stored = {};
        try {
            stored = JSON.parse(sessionStorage.getItem("gpk_utm_attribution") || "{}");
        } catch (e) {}
        var params = new URLSearchParams(window.location.search);
        var keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid"];
        var merged = Object.assign({}, stored);
        var updated = false;
        keys.forEach(function (k) {
            var v = (params.get(k) || "").trim();
            if (v) {
                merged[k] = v;
                updated = true;
            }
        });
        if (updated) {
            merged.landing_url = window.location.href;
            try { sessionStorage.setItem("gpk_utm_attribution", JSON.stringify(merged)); } catch (e) {}
        }
        return merged;
    }

    function buildPayload(form) {
        var formType = form.getAttribute("data-gpk-form") || "";
        var utms = getPersistedUtms();
        var payload = {
            form_type: formType,
            lang: isEnglish ? "en" : "es",
            _elapsed_ms: Math.max(0, Date.now() - formLoadedAt),
            landing_url: utms.landing_url || window.location.href,
            referrer_url: document.referrer || utms.referrer_url || "",
            utm_source: utms.utm_source || "",
            utm_medium: utms.utm_medium || "",
            utm_campaign: utms.utm_campaign || "",
            utm_content: utms.utm_content || "",
            utm_term: utms.utm_term || "",
            gclid: utms.gclid || "",
            fbclid: utms.fbclid || ""
        };

        var elements = form.querySelectorAll("input, select, textarea");
        elements.forEach(function (el) {
            if (!el.name || el.disabled || el.type === "file" || el.type === "submit" || el.type === "button") return;
            if (el.type === "radio") {
                if (el.checked) payload[el.name] = el.value.trim();
                return;
            }
            if (el.type === "checkbox") {
                payload[el.name] = el.checked ? (el.value && el.value !== "on" ? el.value : true) : false;
                return;
            }
            var val = el.value.trim();
            if (val !== "") payload[el.name] = val;
        });

        var consentCheckbox = form.querySelector("[data-gpk-consent-whatsapp]");
        payload.consent_whatsapp = !!(consentCheckbox && consentCheckbox.checked);
        payload.consent_text = isEnglish ? WHATSAPP_CONSENT_TEXT_EN : WHATSAPP_CONSENT_TEXT;

        Object.keys(payload).forEach(function (key) {
            if (payload[key] === "") delete payload[key];
        });

        return payload;
    }

    function bindSubmit(form) {
        var status = form.querySelector(".gpk-status");
        var button = form.querySelector(".gpk-submit");

        form.addEventListener("submit", function (event) {
            event.preventDefault();

            var successMsg = isEnglish
                ? "Thank you. Your information was sent successfully. Our team will contact you very soon."
                : "Gracias. Tu información fue enviada correctamente. Nuestro equipo te contactará muy pronto.";
            var errorMsg = isEnglish
                ? "There was a problem processing your request. Please try again."
                : "Hubo un problema al procesar y enviar tu solicitud. Por favor inténtalo de nuevo.";
            var netErrorMsg = isEnglish
                ? "Could not connect to the server. Check your connection and try again."
                : "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";

            var honeypot = form.querySelector('[name="_gotcha"]');
            if ((honeypot && honeypot.value) || (Date.now() - formLoadedAt < 1800)) {
                form.reset();
                resetDynamicState(form);
                showStatus(status, "ok", successMsg);
                return;
            }

            if (form.getAttribute("data-gpk-form") === "contacto" && !form.querySelector('input[name="producto_interes"]:checked')) {
                showStatus(status, "error", isEnglish ? "Please select a product of interest." : "Por favor selecciona un producto de interés.");
                return;
            }

            var label = button.textContent;
            button.disabled = true;
            button.textContent = isEnglish ? "Sending..." : "Enviando...";
            status.className = "gpk-status";
            status.textContent = "";

            var payload = buildPayload(form);

            function applyStatus(type, message) {
                if (type === "ok") {
                    form.reset();
                    resetDynamicState(form);
                }
                showStatus(status, type, message);
            }

            function restoreButton() {
                button.disabled = false;
                button.textContent = label;
            }

            function trackFormLead(data) {
                var formType = payload.form_type || form.getAttribute("data-gpk-form") || "contacto";
                var contentName = payload.producto_interes_nombre || payload.producto_interes || payload.ubicacion_interes || payload.categoria || formType;
                try {
                    if (typeof window.fbq === "function") {
                        window.fbq("track", "Lead", {
                            content_category: formType,
                            content_name: contentName
                        });
                    }
                } catch (e) {}
                try {
                    window.dataLayer = window.dataLayer || [];
                    if (formType === "contacto") {
                        window.dataLayer.push({
                            event: "form_submit",
                            form_type: formType,
                            producto: contentName,
                            giro_industria: payload.giro_industria || "",
                            utm_source: payload.utm_source || "",
                            utm_medium: payload.utm_medium || "",
                            utm_campaign: payload.utm_campaign || "",
                            gclid: payload.gclid || "",
                            submission_id: (data && data.id) ? data.id : ""
                        });
                    }
                    window.dataLayer.push({
                        event: "gpk_form_submit",
                        form_type: formType,
                        producto: contentName,
                        giro_industria: payload.giro_industria || "",
                        utm_source: payload.utm_source || "",
                        utm_medium: payload.utm_medium || "",
                        utm_campaign: payload.utm_campaign || "",
                        gclid: payload.gclid || "",
                        submission_id: (data && data.id) ? data.id : ""
                    });
                } catch (e) {}
            }

            function handleResponse(res) {
                return res.json().catch(function () { return {}; }).then(function (data) {
                    if (res.ok && data && data.ok === true && data.email_sent !== false) {
                        trackFormLead(data);
                        applyStatus("ok", successMsg);
                        return;
                    }
                    var serverErr = (data && data.error) ? data.error : errorMsg;
                    applyStatus("error", serverErr);
                });
            }

            var hasFile = false;
            var fileInputs = form.querySelectorAll('input[type="file"]');
            fileInputs.forEach(function (input) {
                if (input.files && input.files[0]) hasFile = true;
            });

            if (hasFile) {
                var formData = new FormData();
                Object.keys(payload).forEach(function (key) {
                    if (payload[key] !== undefined && payload[key] !== null && payload[key] !== "") {
                        formData.append(key, String(payload[key]));
                    }
                });
                fileInputs.forEach(function (input) {
                    if (input.files && input.files[0]) formData.append(input.name, input.files[0]);
                });

                fetch(WEBHOOK_URL, {
                    method: "POST",
                    body: formData
                })
                    .then(handleResponse)
                    .catch(function () {
                        applyStatus("error", netErrorMsg);
                    })
                    .finally(restoreButton);
            } else {
                fetch(WEBHOOK_URL, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                })
                    .then(handleResponse)
                    .catch(function () {
                        applyStatus("error", netErrorMsg);
                    })
                    .finally(restoreButton);
            }
        });
    }

    function showStatus(status, type, message) {
        status.className = "gpk-status " + (type === "ok" ? "is-ok" : "is-error");
        status.textContent = message;
        status.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
})();
