# Tabla Completa de Redirecciones 301 y Cierre Fase 2 (11 de diciembre de 2026) — Grupak

**Sitio:** `https://www.grupak.com.mx` (Webflow)  
**Objetivo:** Sustituir las redirecciones que enviaban tráfico de producto a la portada (`/?producto=...`) por redirecciones `301` directas a cada página nativa de producto, evitar errores `404` y preservar autoridad SEO en Google y Semrush.

---

## 1. Páginas de Producto Nativas Publicadas (Destinos Finales `HTTP 200`)

Todas cuentan con `H1` único, copy SEO/AEO nativo en HTML, `og:image`, datos estructurados JSON-LD (`Product`/`Service` + `FAQPage` + `BreadcrumbList`), enlaces internos en Navbar y Footer, Meta Pixel (`2008229130063325`) y GTM (`GTM-WJTC76CG`):

| Producto / Categoría | URL Final Canónica | Estado Staging (`grupak.webflow.io`) |
|---|---|---|
| Lámina de cartón corrugado | `/lamina` | `200 OK` |
| Rollos de papel liner y medium (desde 110 g/m²) | `/papel` | `200 OK` |
| Cajas de cartón corrugado (brief oficial Grupak) | `/cajas-de-carton-corrugado` | `200 OK` |
| Impresión digital en cartón corrugado (brief oficial Grupak) | `/impresion-digital-carton-corrugado` | `200 OK` |
| Grabados y preprensa flexográfica | `/grabados` | `200 OK` |
| Grupak Energía (cogeneración) | `/energia` | `200 OK` |

---

## 2. Acción Inmediata en Webflow: Corregir Redirecciones Existentes (`/?producto=...`)

En **Webflow → Site Settings → Publishing → 301 Redirects**:
1. Localizar cualquier regla existente que apunte a `/?producto=laminas` (o `/?gpkProduct=laminas`) y cambiar el destino a **`/lamina`**.
2. Hacer lo mismo con cualquier otra regla que apunte a `/?producto=papel`, `/?producto=cajas`, `/?producto=grabados` o `/?producto=energia`:
   - `/?producto=papel` → cambiar destino a **`/papel`**
   - `/?producto=cajas` → cambiar destino a **`/cajas-de-carton-corrugado`**
   - `/?producto=grabados` → cambiar destino a **`/grabados`**
   - `/?producto=energia` → cambiar destino a **`/energia`**

---

## 3. Tabla Completa de Redirecciones `301` (`URL vieja → URL nueva`)

### A. Redirecciones ya activas y verificadas en producción (`www.grupak.com.mx`)

| URL Vieja (Old Path) | URL Nueva (Redirect to Path) | Código | Estado |
|---|---|---|---|
| `/post/trazabilidad-resistencia-y-logistica-el-papel-de-grupak-en-cadenas-de-suministro-mas-eficientes-a8228` | `/post/trazabilidad-resistencia-y-logistica-el-papel-de-grupak-en-cadenas-de-suministro-mas-eficientes` | `301` | Verificada en prod |
| `/post/como-una-empresa-mexicana-con-3-plantas-sostiene-la-cadena-de-suministro-de-miles-de-negocios-en-el-pais` | `/post/como-una-empresa-mexicana-con-5-plantas-sostiene-la-cadena-de-suministro-de-miles-de-negocios-en-el-pais` | `301` | Verificada en prod |

### B. Redirecciones de producto y variantes a cargar en Webflow 301 Redirects

| URL Vieja (Old Path) | URL Nueva (Redirect to Path) | Código | Motivo |
|---|---|---|---|
| `/cajas` | `/cajas-de-carton-corrugado` | `301` | Slug corto a URL canónica oficial |
| `/cajas-de-carton` | `/cajas-de-carton-corrugado` | `301` | Variante SEO de cajas |
| `/empaques` | `/cajas-de-carton-corrugado` | `301` | Variante histórica de empaques |
| `/laminas` | `/lamina` | `301` | Plural hacia página de lámina |
| `/laminas-de-carton` | `/lamina` | `301` | Keyword objetivo láminas de cartón |
| `/laminas-de-carton-corrugado` | `/lamina` | `301` | Keyword #1 láminas de cartón corrugado |
| `/hojas-de-carton` | `/lamina` | `301` | Keyword objetivo hojas de cartón |
| `/impresion-digital` | `/impresion-digital-carton-corrugado` | `301` | Slug corto hacia URL oficial |
| `/rollos-de-papel` | `/papel` | `301` | Variante descriptiva de papel |
| `/papel-reciclado` | `/papel` | `301` | Variante descriptiva de papel |
| `/grupak-energia` | `/energia` | `301` | Variante de marca energía |
| `/productos/lamina` | `/lamina` | `301` | Estructura anterior `/productos/*` |
| `/productos/laminas` | `/lamina` | `301` | Estructura anterior `/productos/*` |
| `/productos/papel` | `/papel` | `301` | Estructura anterior `/productos/*` |
| `/productos/cajas` | `/cajas-de-carton-corrugado` | `301` | Estructura anterior `/productos/*` |
| `/productos/grabados` | `/grabados` | `301` | Estructura anterior `/productos/*` |
| `/productos/energia` | `/energia` | `301` | Estructura anterior `/productos/*` |

### C. Pendiente de confirmar con listado histórico de Search Console / Semrush (si existen)

- URL histórica exacta de **`fortia kiosco`** (ej. `/fortia-kiosco` o `/fortia`) → redirigir `301` a `/cajas-de-carton-corrugado` (o a la página que indique Grupak).
- URL histórica exacta de **`corrugated packaging box`** (EN) → redirigir `301` a `/cajas-de-carton-corrugado` (o versión EN si se habilita).

---

## 4. Verificación de Medición — Píxel de Meta (`2008229130063325`)

- **Base del Píxel (`PageView`):** verificado presente en portada, `/contacto` y en las 6 nuevas páginas de producto.
- **Evento `Lead`:** implementado en `widgets/formulario/formulario.js` — se dispara con `fbq('track', 'Lead', { content_category, content_name })` únicamente cuando `/api/submissions` confirma `ok: true` y `email_sent !== false` (también empuja `gpk_form_submit` al `dataLayer` para GTM).
- **Evento `Contact`:** implementado en `widgets/chat-flotante/chat-flotante.js` — se dispara con `fbq('track', 'Contact', { content_name: 'WhatsApp' })` al hacer clic en ValerIA o cualquier enlace `wa.me` / `api.whatsapp.com` del sitio (también empuja `gpk_whatsapp_click` al `dataLayer` para GTM).

---

## 5. Siguiente Paso para Dejarlo 100% en Producción

1. En **Webflow → Site Settings → Publishing → 301 Redirects**: actualizar la regla vieja de láminas (`/?producto=laminas` → `/lamina`) y agregar las reglas de la **Sección 3B**.
2. Publicar Webflow a **`www.grupak.com.mx`** (incluye las 6 páginas de producto actualizadas con `110 g/m²`, el directorio rastreable de ubicaciones con `LocalBusiness` JSON-LD en `/contacto` y el contador inicial `5 Plantas` en la portada).
3. Ejecutar verificación automática de HTTP `301` / `200` en `www.grupak.com.mx` y solicitar reindexación en **Google Search Console** para las 6 URLs de producto y el nuevo `/sitemap.xml`.
