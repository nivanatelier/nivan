// ==============================
// LÍMITES DE CARACTERES EN TODOS LOS CAMPOS
// ==============================
// Cada campo de texto tiene un máximo, se limpian los caracteres de
// control/invisibles al escribir o pegar, y esto también vale para los
// campos que la app crea después (perfil, respuestas, etc.).
// Ojo: corre en el navegador; con backend hay que repetirlo en el servidor.

const REGEX_RAROS_NIVAN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const LIMITES_CAMPOS_NIVAN = {
    buscadorRapido: 150, buscador: 150, disenoElegido: 60, descripcionIdea: 300, colorMedida: 20,
    emailMedida: 60, nombrePublicacion: 60, marcaPublicacion: 40, precioPublicacion: 7,
    tramoPrecioInput: 7, etiquetasPublicacion: 120, descripcionPublicacion: 500,
    historiaDisenadaPor: 60, historiaFabricadaPor: 60, historiaMateriales: 120, historiaTecnica: 60,
    nombreRuedaColorInput: 30, loginEmail: 60, loginPassword: 128, recuperarEmail: 60, cuentaPassConfirmNivan: 128, cuentaCodigo2FANivan: 12, cuentaTextoEliminarNivan: 10, dosPasosCodigoLogin: 12, dosPasosCodigoActivarNivan: 6, dosPasosPassConfirmNivan: 128, recuperarCodigo: 6, recuperarPassNueva: 128, recuperarPassRepetir: 128, registroNombre: 50,
    registroEmail: 60, registroPassword: 128, textoPreguntaVendedor: 300, nombreCompra: 50,
    telefonoCompra: 20, emailCompra: 60, direccionCompra: 80, ciudadCompra: 40, codigoPostal: 8,
    notasCompra: 300, dirAliasNivan: 20, dirCalleNivan: 80, dirCiudadNivan: 40, dirCPNivan: 8, tarjetaTitularNivan: 40, mpCuentaNivan: 60, bioPerfilLateralInput: 300, bioTrabajoPerfilLateralInput: 500,
    bioTiendaPerfilLateralInput: 500,
    textoNuevaPublicacionPerfil: 500, editarNombrePerfilLateral: 50, editarApodoPerfilLateral: 25,
    editarIdPublicoPerfilLateral: 25, editarGmailPerfilLateral: 60, editarNombreTiendaPerfilLateral: 40
};

// Límites de los campos numéricos: min, max y si tiene que ser entero.
// Precio máximo de una prenda: depende del país (Argentina ARS 250.000, Uruguay UYU 7.000). Medidas en cm.
const PRECIO_MAXIMO_NIVAN = datosPaisNivan().precioMaximo;
const LIMITES_NUMEROS_NIVAN = {
    bustoMedida: [1, 250, false], cinturaMedida: [1, 250, false], caderaMedida: [1, 250, false], alturaMedida: [1, 250, false],
    perfilBusto: [1, 250, false], perfilCintura: [1, 250, false], perfilCadera: [1, 250, false], perfilAltura: [1, 250, false],
    presupuestoMedida: [0, PRECIO_MAXIMO_NIVAN, true],
    filtroPrecioMin: [0, PRECIO_MAXIMO_NIVAN, true], filtroPrecioMax: [0, PRECIO_MAXIMO_NIVAN, true],
    cantidadMinimaMayorPublicacion: [1, 10000, true], tramoCantidadInput: [1, 10000, true],
    stockPublicacion: [0, 10000, true], diasPublicacion: [0, 365, true], tramoDiasInput: [0, 365, true],
    cantidadCompraDetalle: [1, 1000, true]
};
const LIMITE_NUMERO_PREDETERMINADO_NIVAN = [0, 10000, true];

function obtenerLimiteNumeroNivan(el) {
    const id = el.id || "";
    if (LIMITES_NUMEROS_NIVAN[id]) return LIMITES_NUMEROS_NIVAN[id];
    // Tabla de medidas de cada publicación (busto_, cintura_, cadera_, largo_).
    if (/^(busto|cintura|cadera|largo)_/.test(id)) return [0, 250, false];
    return LIMITE_NUMERO_PREDETERMINADO_NIVAN;
}

function numeroValidoNivan(el) {
    const v = el.value;
    if (v === "") return true;
    const lim = obtenerLimiteNumeroNivan(el);
    const digitos = String(lim[1]).length;
    const formato = lim[2]
        ? new RegExp("^\\d{1," + digitos + "}$")
        : new RegExp("^\\d{1," + digitos + "}(\\.\\d{0,1})?$");
    return formato.test(v) && Number(v) <= lim[1];
}

// Guarda el valor bueno antes de cada cambio, para poder volver a él.
document.addEventListener("beforeinput", function(e) {
    const el = e.target;
    if (el && el.tagName === "INPUT" && el.type === "number" && !el.validity.badInput) el.dataset.valorPrevio = el.value;
}, true);

// En campos numéricos no se pueden escribir e, +, - ni (si es entero) decimales.
document.addEventListener("keydown", function(e) {
    const el = e.target;
    if (!el || el.tagName !== "INPUT" || el.type !== "number" || e.ctrlKey || e.metaKey || e.altKey) return;
    const lim = obtenerLimiteNumeroNivan(el);
    if (["e", "E", "+", "-"].indexOf(e.key) !== -1 || (lim[2] && (e.key === "." || e.key === ","))) e.preventDefault();
}, true);

// Deja el valor dentro de [min, max] (y entero si corresponde).
function acotarNumeroNivan(el, alSalir) {
    if (el.value === "") return;
    const lim = obtenerLimiteNumeroNivan(el);
    const min = el.hasAttribute("min") ? Math.max(Number(el.min), lim[0]) : lim[0];
    let n = Number(el.value);

    if (!isFinite(n)) { el.value = ""; return; }
    if (lim[2]) n = Math.floor(n);
    if (n > lim[1]) n = lim[1];
    if (alSalir && n < min) n = min;
    if (String(n) !== el.value && (n > lim[1] || alSalir || lim[2])) el.value = String(n);
}

const LIMITES_TIPO_NIVAN = { text: 100, search: 80, email: 120, tel: 20, password: 128, url: 200, textarea: 500 };

// Correo válido: algo antes del @, un dominio (gmail.com, hotmail.com,
// outlook.com, yahoo.com.ar, etc.) y una terminación de 2 letras o más.
// Sin espacios, sin puntos seguidos, sin punto al principio o al final.
const MENSAJE_EMAIL_INVALIDO_NIVAN = "Ingresá un correo electrónico válido";

const TLDS_GENERICOS_NIVAN = ["com","net","org","edu","gov","mil","int","info","biz","name","pro","io","ai","app","dev","online","store","shop","site","tech","cloud","email","mobi","xyz","club","live","me","tv","cc"];
const TLDS_PAISES_NIVAN = "ad ae af ag al am ao ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cd cf cg ch ci ck cl cm cn co cr cu cv cw cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gt gu gw gy hk hn hr ht hu id ie il im in iq ir is it je jm jo jp ke kg kh ki km kn kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md mg mk ml mm mn mo mq mr ms mt mu mv mw mx my mz na nc ne ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg si sk sl sm sn so sr st sv sy sz tc td tg th tj tl tm tn to tr tt tw tz ua ug uk us uy uz va vc ve vg vi vn vu ws ye za zm zw".split(" ");

// Proveedores conocidos: con qué terminaciones existen de verdad.
const PROVEEDORES_EMAIL_NIVAN = {
    gmail: ["com"], hotmail: ["com", "es", "com.ar"], outlook: ["com", "es"],
    yahoo: ["com", "es", "com.ar", "com.mx"], icloud: ["com"], protonmail: ["com"]
};
const OTROS_PROVEEDORES_NIVAN = ["mail", "live", "msn", "gmx", "zoho", "proton", "aol", "fastmail", "yandex", "tutanota"];

function distanciaTextoNivan(a, b) {
    const d = [];
    for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (let j = 1; j <= b.length; j++) { d[0][j] = j; }
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
    }
    return d[a.length][b.length];
}

function esEmailValidoNivan(email) {
    const e = String(email == null ? "" : email).trim().toLowerCase();
    if (!e || e.length > 60 || e.indexOf("..") !== -1) return false;
    if (!/^[a-z0-9](?:[a-z0-9._%+\-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(e)) return false;

    const dominio = e.split("@")[1];
    const partes = dominio.split(".");
    const terminacion = partes[partes.length - 1];

    // La terminación tiene que existir de verdad (.com, .uy, .ar...): "fail.xom" no pasa.
    if (TLDS_GENERICOS_NIVAN.indexOf(terminacion) === -1 && TLDS_PAISES_NIVAN.indexOf(terminacion) === -1) return false;
    if (partes[0].length < 2) return false;

    // Proveedores conocidos: tienen que estar bien escritos (no "gmial.com" ni "gmail.co").
    const nombre = partes[0];
    const resto = partes.slice(1).join(".");
    if (PROVEEDORES_EMAIL_NIVAN[nombre]) return PROVEEDORES_EMAIL_NIVAN[nombre].indexOf(resto) !== -1;

    if (nombre.length >= 4 && OTROS_PROVEEDORES_NIVAN.indexOf(nombre) === -1) {
        const parecido = Object.keys(PROVEEDORES_EMAIL_NIVAN).some(function(prov) {
            return distanciaTextoNivan(nombre, prov) <= (nombre.length >= 5 ? 2 : 1);
        });
        if (parecido) return false;
    }

    return true;
}

function limpiarTextoNivan(texto, max) {
    let t = String(texto == null ? "" : texto).replace(REGEX_RAROS_NIVAN, "").replace(/[<>]/g, "");
    if (max && t.length > max) {
        t = t.slice(0, max);
        if (/[\uD800-\uDBFF]$/.test(t)) t = t.slice(0, -1);
    }
    return t;
}

function esCampoTextoNivan(el) {
    if (el.tagName === "TEXTAREA") return true;
    return el.tagName === "INPUT" && Object.prototype.hasOwnProperty.call(LIMITES_TIPO_NIVAN, el.type);
}

function actualizarContadorNivan(el) {
    const c = el.nextElementSibling;
    if (!c || !c.classList.contains("contadorCaracteresNivan")) return;
    c.textContent = el.value.length + "/" + el.maxLength + (el.value.length >= el.maxLength ? " · límite alcanzado" : "");
    c.classList.toggle("lleno", el.value.length >= el.maxLength);
}

function prepararContadorNivan(el) {
    const c = el.nextElementSibling;
    if (!c || !c.classList.contains("contadorCaracteresNivan")) {
        el.insertAdjacentHTML("afterend", '<small class="contadorCaracteresNivan"></small>');
    }
    actualizarContadorNivan(el);
}

function aplicarLimitesNivan(raiz) {
    if (!raiz || raiz.nodeType !== 1) return;
    const lista = Array.from(raiz.querySelectorAll("input, textarea"));
    if (raiz.matches("input, textarea")) lista.push(raiz);

    lista.forEach(function(el) {
        if (el.readOnly) return;

        if (el.tagName === "INPUT" && el.type === "number") {
            const lim = obtenerLimiteNumeroNivan(el);
            el.max = String(lim[1]);
            if (!el.hasAttribute("min") || Number(el.min) < lim[0]) el.min = String(lim[0]);
            return;
        }

        if (!esCampoTextoNivan(el)) return;

        if (!el.hasAttribute("maxlength")) {
            const id = el.id || "";
            const tipo = el.tagName === "TEXTAREA" ? "textarea" : el.type;
            let limite = LIMITES_CAMPOS_NIVAN[id];
            if (!limite && id.indexOf("respuestaPregunta_") === 0) limite = 500;
            el.maxLength = limite || LIMITES_TIPO_NIVAN[tipo];
        }

        // Los campos con data-contador muestran "0/300" debajo. El resto
        // (buscadores, etc.) simplemente no deja escribir de más, sin avisar.
        if (el.hasAttribute("data-contador")) prepararContadorNivan(el);
    });
}

document.addEventListener("input", function(e) {
    const el = e.target;
    if (!el || !el.tagName || el.readOnly) return;

    if (el.tagName === "INPUT" && el.type === "number") {
        // Si lo escrito pasa el máximo (o tiene más dígitos de los
        // permitidos), se deshace y queda el valor anterior: no deja escribir de más.
        if (!el.validity.badInput && !numeroValidoNivan(el)) el.value = el.dataset.valorPrevio || "";
        return;
    }

    if (!esCampoTextoNivan(el)) return;

    let limpio = limpiarTextoNivan(el.value, el.maxLength > 0 ? el.maxLength : 0);
    // Las contraseñas pueden llevar < o >; el resto de los campos no.
    if (el.type === "password") limpio = String(el.value).replace(REGEX_RAROS_NIVAN, "").slice(0, el.maxLength > 0 ? el.maxLength : 128);
    if (limpio !== el.value) el.value = limpio;
    if (el.hasAttribute("data-contador")) actualizarContadorNivan(el);
}, true);

// Por si el campo se vació desde el código (al enviar), el contador se
// actualiza cuando la persona vuelve a tocarlo.
document.addEventListener("focusin", function(e) {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute("data-contador")) actualizarContadorNivan(e.target);
});

// Al salir del campo también se corrige si quedó por debajo del mínimo.
document.addEventListener("change", function(e) {
    const el = e.target;
    if (el && el.tagName === "INPUT" && el.type === "number" && !el.readOnly) acotarNumeroNivan(el, true);
}, true);

// ==============================
// ARCHIVOS SUBIDOS (fotos, videos, currículum)
// ==============================
// Todo archivo se revisa ANTES de que la app lo use: máximo 5 MB, cantidad
// máxima, y el tipo se comprueba por el contenido real (no por el nombre).
// Las fotos se vuelven a dibujar y guardar como JPG más chico (así se
// elimina cualquier contenido escondido y no se llena el almacenamiento).

const MAX_BYTES_ARCHIVO_NIVAN = 5 * 1024 * 1024;
// Las fotos sacadas con la cámara del celular pueden pesar 10 MB o más: se aceptan hasta este tope
// y se achican enseguida. El límite de 5 MB se aplica al resultado ya achicado.
const MAX_BYTES_FOTO_ORIGINAL_NIVAN = 40 * 1024 * 1024;
const MAX_ARCHIVOS_POR_CAMPO_NIVAN = 6;

async function detectarTipoArchivoNivan(archivo) {
    const b = new Uint8Array(await archivo.slice(0, 16).arrayBuffer());
    const t = function(i, txt) { return txt.split("").every(function(c, k) { return b[i + k] === c.charCodeAt(0); }); };

    if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return "jpeg";
    if (b[0] === 0x89 && t(1, "PNG")) return "png";
    if (t(0, "GIF8")) return "gif";
    if (t(0, "RIFF") && t(8, "WEBP")) return "webp";
    if (t(4, "ftyp")) {
        const marca = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
        if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].indexOf(marca) !== -1) return "heic";
        if (marca === "avif" || marca === "avis") return "heic";
        return "mp4";
    }
    if (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) return "webm";
    if (t(0, "%PDF")) return "pdf";
    if (b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0) return "doc";
    if (b[0] === 0x50 && b[1] === 0x4B && b[2] === 3 && b[3] === 4) return "docx";
    return "";
}

function tipoPermitidoEnCampoNivan(tipo, accept) {
    const fichas = (accept || "image/*").split(",").map(function(x) { return x.trim(); });
    if (["jpeg", "png", "gif", "webp"].indexOf(tipo) !== -1) return fichas.indexOf("image/*") !== -1;
    if (["mp4", "webm"].indexOf(tipo) !== -1) return fichas.indexOf("video/*") !== -1;
    if (tipo === "pdf") return fichas.indexOf(".pdf") !== -1;
    if (tipo === "doc") return fichas.indexOf(".doc") !== -1;
    if (tipo === "docx") return fichas.indexOf(".docx") !== -1;
    return false;
}

async function comprimirImagenNivan(archivo, medidas) {
    try {
        const bmp = await createImageBitmap(archivo);
        if (bmp.width * bmp.height > 40000000) { if (bmp.close) bmp.close(); return null; }

        const calidadSubida = medidas || calidadSubidaNivan();
        const escala = Math.min(1, calidadSubida.lado / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bmp.width * escala));
        c.height = Math.max(1, Math.round(bmp.height * escala));

        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        if (bmp.close) bmp.close();

        const blob = await new Promise(function(ok) { c.toBlob(ok, "image/jpeg", calidadSubida.calidad); });
        return blob ? new File([blob], "img_" + Date.now() + ".jpg", { type: "image/jpeg" }) : null;
    } catch (e) {
        return null;
    }
}

async function validarArchivosNivan(el) {
    const archivos = Array.from(el.files);
    const rechazar = function(msg) { alert(msg); el.value = ""; return false; };

    if (archivos.length > MAX_ARCHIVOS_POR_CAMPO_NIVAN) return rechazar("Podés subir hasta " + MAX_ARCHIVOS_POR_CAMPO_NIVAN + " archivos.");

    const listos = [];

    // Los campos de la verificación de identidad guardan la foto con más detalle para que se lea el documento.
    const esDocumento = /^registroFoto_/.test(el.id || "");
    const medidasDocumento = esDocumento ? { lado: 2000, calidad: 0.88 } : null;

    for (const f of archivos) {
        const tipo = await detectarTipoArchivoNivan(f);

        if (tipo === "heic") {
            return rechazar("Tu celular guardó la foto en formato HEIC y no se puede leer. Cambiá la cámara a formato \"Más compatible\" (JPG) o sacá una captura de pantalla de la foto, y subila de nuevo.");
        }

        const esFoto = tipo === "jpeg" || tipo === "png" || tipo === "webp";
        if (f.size > (esFoto ? MAX_BYTES_FOTO_ORIGINAL_NIVAN : MAX_BYTES_ARCHIVO_NIVAN)) {
            return rechazar(esFoto ? "La foto es demasiado grande." : "El archivo no puede pesar más de 5 MB.");
        }
        if (!tipoPermitidoEnCampoNivan(tipo, el.getAttribute("accept"))) return rechazar("Ese tipo de archivo no está permitido.");

        if (esFoto) {
            const nueva = await comprimirImagenNivan(f, medidasDocumento);
            if (!nueva) return rechazar("La imagen no es válida.");
            if (nueva.size > MAX_BYTES_ARCHIVO_NIVAN) return rechazar("La foto sigue pesando más de 5 MB. Probá con otra.");
            listos.push(nueva);
        } else {
            listos.push(f);
        }
    }

    try {
        const dt = new DataTransfer();
        listos.forEach(function(f) { dt.items.add(f); });
        el.files = dt.files;
    } catch (e) {}

    return true;
}

// Se revisa antes que cualquier otro código de la app: si el archivo no pasa,
// el resto de la app ni se entera; si pasa, se vuelve a avisar el cambio.
document.addEventListener("change", function(e) {
    const el = e.target;
    if (!el || el.tagName !== "INPUT" || el.type !== "file" || !el.files || !el.files.length) return;

    if (el.dataset.archivoRevisado === "1") {
        delete el.dataset.archivoRevisado;
        return;
    }

    e.stopImmediatePropagation();
    e.stopPropagation();

    validarArchivosNivan(el).then(function(ok) {
        if (!ok) return;
        el.dataset.archivoRevisado = "1";
        el.dispatchEvent(new Event("change", { bubbles: true }));
    });
}, true);

// Si el almacenamiento del navegador se llena, guardar ya no rompe la página.
(function() {
    const guardarOriginal = Storage.prototype.setItem;

    Storage.prototype.setItem = function(clave, valor) {
        try {
            return guardarOriginal.call(this, clave, valor);
        } catch (e) {
            console.warn("No se pudo guardar", clave, e);
        }
    };
})();

aplicarLimitesNivan(document.body);

new MutationObserver(function(cambios) {
    cambios.forEach(function(c) {
        c.addedNodes.forEach(function(n) { aplicarLimitesNivan(n); });
    });
}).observe(document.body, { childList: true, subtree: true });

function seleccionarTalle(boton, idProducto) {
    document.querySelectorAll(".talleBtn").forEach(function(btn) {
        btn.classList.remove("activo");
    });

    boton.classList.add("activo");

    actualizarEstadoAMedidaDetalleNivan(idProducto);
}

// ==============================
// AVISO "¿TE QUEDA?" AL ELEGIR TALLE
// ==============================
// Compara las medidas guardadas del usuario (nivanPerfilCorporal)
// con la fila del talle en la tabla de medidas de la publicación.
// Diferencias en cm: más de 2 cm por encima del talle = ajustado;
// más de 12 cm por debajo = holgado.

const MEDIDAS_AVISO_TALLE = [
    { clave: "busto", perfil: "busto", etiqueta: "de busto" },
    { clave: "cintura", perfil: "cintura", etiqueta: "de cintura" },
    { clave: "cadera", perfil: "cadera", etiqueta: "de cadera" }
];

function evaluarTalleSegunMedidas(medidasTalle, perfil) {
    const resultado = { ajustado: [], holgado: [], comparadas: 0 };

    MEDIDAS_AVISO_TALLE.forEach(function(m) {
        const talle = Number(medidasTalle && medidasTalle[m.clave]);
        const cuerpo = Number(perfil[m.perfil]);
        if (!talle || !cuerpo) return;

        resultado.comparadas++;
        const etiqueta = (m.clave === "busto" && perfil.tipo === "Hombre") ? "de pecho" : m.etiqueta;

        if (cuerpo - talle > 2) resultado.ajustado.push(etiqueta);
        else if (talle - cuerpo > 12) resultado.holgado.push(etiqueta);
    });

    return resultado;
}

function unirListaAvisoTalle(lista) {
    if (lista.length <= 1) return lista.join("");
    return lista.slice(0, -1).join(", ") + " y " + lista[lista.length - 1];
}

// ¿Tiene el usuario sus medidas cargadas? (busto, cintura y cadera)
function tieneMedidasCargadasNivan() {
    try {
        const perfil = JSON.parse(localStorage.getItem("nivanPerfilCorporal") || "null");
        return !!(perfil && perfil.busto && perfil.cintura && perfil.cadera);
    } catch (e) {
        return false;
    }
}

function esTalleAMedidaNivan(talle) {
    return String(talle || "").trim().toLowerCase() === "a medida";
}

// Para pedir una prenda "A medida" primero hay que cargar las medidas.
// Si está elegido "A medida" y faltan, se muestra "Cargar mis medidas"
// y se bloquean "Comprar" y "Agregar al carrito". Con otros talles no
// se muestra nada.
function actualizarEstadoAMedidaDetalleNivan(idProducto) {
    const contenido = document.getElementById("contenidoProducto");
    if (!contenido) return;

    const seccion = contenido.querySelector(".detalleSeccion");
    const activo = contenido.querySelector(".talleBtn.activo");
    const necesitaMedidas = !!(activo && esTalleAMedidaNivan(activo.textContent) && !tieneMedidasCargadasNivan());

    let aviso = contenido.querySelector(".avisoMedidasTalle:not(.avisoAyudaTalleNivan)");

    if (necesitaMedidas && seccion) {
        if (!aviso) {
            aviso = document.createElement("div");
            seccion.appendChild(aviso);
        }
        aviso.className = "avisoMedidasTalle";
        aviso.innerHTML =
            "<strong>📏 Medidas</strong>" +
            "<p>Para pedir esta prenda a medida, primero cargá tus medidas.</p>" +
            '<button type="button" class="avisoMedidasTalleBtn" onclick="irAAyudaTalle()">Cargar mis medidas</button>';
    } else if (aviso) {
        aviso.remove();
    }

    contenido.querySelectorAll(".botonComprarDetalle, .botonAgregarCarritoDetalle").forEach(function(btn) {
        btn.disabled = necesitaMedidas;
        btn.classList.toggle("bloqueadoPorMedidasNivan", necesitaMedidas);
    });
}

// ==============================
// "¿QUÉ TALLE ME QUEDA?"
// ==============================
// Sin medidas cargadas: avisa un momento y lleva a Medidas (modelo 3D) con el panel abierto.
// Con medidas: compara con la tabla de la publicación y muestra un cartelito con el talle que te queda,
// o avisa que ninguno es compatible. Un talle sirve si cada medida suya (busto, cintura, cadera) es igual
// o mayor que la tuya; de los que sirven se elige el más ajustado.
function ayudaTalleNivan(idProducto) {
    if (!tieneMedidasCargadasNivan()) {
        if (typeof mostrarToastNivan === "function") mostrarToastNivan("Cargá tus medidas para saber qué talle te queda.", 3500);
        irAAyudaTalle();
        return;
    }

    const producto = productos.find(function(p) { return p.id === idProducto; });
    const contenido = document.getElementById("contenidoProducto");
    if (!producto || !contenido) return;

    let perfil = {};
    try { perfil = JSON.parse(localStorage.getItem("nivanPerfilCorporal") || "{}") || {}; } catch (e) { perfil = {}; }
    const mias = { busto: Number(perfil.busto), cintura: Number(perfil.cintura), cadera: Number(perfil.cadera) };

    const tabla = producto.tablaMedidas || {};
    const claves = ["busto", "cintura", "cadera"];
    let hayTabla = false;
    let mejor = null;

    Object.keys(tabla).forEach(function(talle) {
        const fila = tabla[talle] || {};
        let comparadas = 0;
        let sobra = 0;
        let sirve = true;
        claves.forEach(function(k) {
            const valor = Number(fila[k]);
            if (!(valor > 0)) return;
            comparadas++;
            if (valor < mias[k]) sirve = false;
            else sobra += valor - mias[k];
        });
        if (!comparadas) return;
        hayTabla = true;
        if (sirve && (!mejor || sobra < mejor.sobra)) mejor = { talle: talle, sobra: sobra };
    });

    const tallesPubl = Array.isArray(producto.talles) ? producto.talles : [];
    const ofreceAMedida = tallesPubl.some(esTalleAMedidaNivan) && !(typeof actuaComoRevendedorEnPublicacion === "function" && actuaComoRevendedorEnPublicacion(producto));

    let clase, cuerpo;
    if (!hayTabla) {
        clase = "alerta";
        cuerpo = "<p>El vendedor no cargó la tabla de medidas de esta publicación, así que no podemos calcular tu talle.</p><small>Podés preguntarle al vendedor.</small>";
    } else if (mejor) {
        clase = "ok";
        cuerpo = "<p>Según tus medidas, te queda bien el talle <b>" + escaparHTMLNivan(mejor.talle) + "</b>.</p><small>Es una guía aproximada: comparamos tus medidas con la tabla de esta publicación.</small>";
    } else {
        clase = "alerta";
        cuerpo = "<p>Ninguno de los talles de esta publicación es compatible con tus medidas.</p>" +
            (ofreceAMedida ? "<small>Podés pedirla en el talle “A medida”.</small>" : "<small>Podés preguntarle al vendedor si tiene otro talle.</small>");
    }

    const viejo = contenido.querySelector(".avisoAyudaTalleNivan");
    if (viejo) viejo.remove();
    const boton = contenido.querySelector(".ayudaTalleBtn");
    if (!boton) return;
    const aviso = document.createElement("div");
    aviso.className = "avisoMedidasTalle avisoAyudaTalleNivan " + clase;
    aviso.innerHTML = '<button type="button" class="avisoMedidasTalleCerrar" aria-label="Cerrar" onclick="this.parentElement.remove()">×</button>' + cuerpo;
    boton.insertAdjacentElement("afterend", aviso);
}

// Se usa al comprar o agregar al carrito: si el talle es "A medida" y no hay medidas, frena.
function exigirMedidasParaAMedidaNivan(talle) {
    if (!esTalleAMedidaNivan(talle) || tieneMedidasCargadasNivan()) return true;
    if (typeof mostrarToastNivan === "function") {
        mostrarToastNivan("Para pedir a medida, primero cargá tus medidas.", 4000);
    }
    return false;
}

document.getElementById("modalProducto").addEventListener(
    "click",
    function(event) {
        if (event.target === this) {
            cerrarProducto();
        }
    }
);

document.addEventListener("keydown", function(event) {
    if (event.key === "Escape") {
        cerrarProducto();
    }
});

// INICIAR APLICACIÓN

// Sumamos al catálogo las publicaciones que se crearon desde
// "Vender" en sesiones anteriores (se guardan en este dispositivo).
// Las que están pausadas (activo: false) no se muestran en el catálogo.
purgarCuentasVencidasNivan();
const cuentasInactivasCatalogoNivan = idsCuentasInactivasNivan();
obtenerPublicacionesNivan().forEach(function(publicacion) {
    if (publicacion.activo === false) return;
    if (publicacion.vendedorId && cuentasInactivasCatalogoNivan[publicacion.vendedorId]) return;
    productos.push(publicacion);
});

// Las publicaciones de todos los países se ven en el catálogo. Cada una guarda su país (las viejas sin país cuentan como Argentina).

    // Textos por país (WhatsApp, moneda, etc.) primero, para que no dependan de que el resto del arranque no falle.
    try { aplicarPaisEnPantallaNivan(); } catch (e) {}
    actualizarFavoritos();
    // Dibuja el carrito guardado y su contador apenas abre la app
    // (antes el número quedaba en 0 hasta abrir el carrito).
    actualizarCarrito();
    mostrarProductos(productos);
    renderizarFeedNivan();
    renderizarVistosRecientemente();
    revisarBajasDePrecio();
    actualizarBadgeNotificaciones();
    try { aplicarPaisEnPantallaNivan(); } catch (e) {}
    abrirProductoDesdeURL();

// Variables para poder pausar/reanudar el render loop
// cuando el usuario entra o sale de la pestaña "Medidas".
let bucle3DActivo = false;
let bucle3DListo = false;

// Cuando el cuerpo ya cargó, guarda cómo volver a dibujarlo con otras medidas.
let cuerpo3DEstado = null;
let cuerpo3DPendiente = false;

// Medidas que hay ahora en pantalla (las escritas o las guardadas).
function medidasCuerpo3DNivan() {
    function valor(id) {
        const campo = document.getElementById(id);
        return campo ? campo.value : '';
    }
    return {
        genero: valor('perfilTipoCuerpo'),
        busto: valor('perfilBusto'),
        cintura: valor('perfilCintura'),
        cadera: valor('perfilCadera'),
        altura: valor('perfilAltura'),
        musculatura: valor('sliderMusculatura'),
        grasa: valor('sliderGrasaCorporal')
    };
}

// Pide dibujar de nuevo el cuerpo con las medidas actuales.
// Si llegan varios cambios seguidos (al escribir o mover un deslizador) se juntan en uno solo.
function actualizarCuerpo3D() {
    if (!cuerpo3DEstado || cuerpo3DPendiente) return;
    cuerpo3DPendiente = true;
    requestAnimationFrame(function() {
        cuerpo3DPendiente = false;
        if (cuerpo3DEstado) cuerpo3DEstado.redibujar();
    });
}

function mostrarErrorVisor3D(visor, titulo, detalle) {
    visor.innerHTML =
        '<div class="visor3DError">' +
            '<div class="visor3DErrorIcono">⚠️</div>' +
            '<strong>' + titulo + '</strong>' +
            '<div class="visor3DErrorDetalle">' + detalle + '</div>' +
        '</div>';
}

async function iniciarCuerpo3D() {

    const visor = document.getElementById("visor3D");

    if (!visor) return;

    // Evita crear el visor dos veces.
    if (visor.dataset.modelo3dIniciado === "1") {
        // El modelo ya está cargado: se reanuda el render y se actualiza
        // con las medidas que haya ahora (por ejemplo, las recién guardadas).
        if (typeof reanudarBucle3D === 'function') reanudarBucle3D();
        actualizarCuerpo3D();
        return;
    }
    visor.dataset.modelo3dIniciado = "1";

    try {

        // Cargamos Three.js y sus controles desde el importmap.
        const THREE = await import("three");

        const { OrbitControls } =
            await import("three/addons/controls/OrbitControls.js");

        const { GLTFLoader } =
            await import("three/addons/loaders/GLTFLoader.js");

        // Reemplaza el contenido de ejemplo por un aviso de carga.
        visor.innerHTML = '<div class="visor3DCarga" id="visor3DCarga">Cargando modelo 3D…</div>';

        const escena = new THREE.Scene();
        escena.background = new THREE.Color(0x111111);

        const ancho = Math.max(1, visor.clientWidth);
        const alto = Math.max(1, visor.clientHeight);

        const camara = new THREE.PerspectiveCamera(
            35,
            ancho / alto,
            0.01,
            1000
        );

        const renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: false
        });

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio || 1, 2)
        );

        renderer.setSize(ancho, alto, false);

        if ("outputColorSpace" in renderer) {
            renderer.outputColorSpace = THREE.SRGBColorSpace;
        }

        visor.appendChild(renderer.domElement);

        // Luces.
        const luzPrincipal = new THREE.DirectionalLight(
            0xffffff,
            3
        );
        luzPrincipal.position.set(2, 4, 5);
        escena.add(luzPrincipal);

        const luzRelleno = new THREE.DirectionalLight(
            0xffffff,
            1.5
        );
        luzRelleno.position.set(-3, 2, 2);
        escena.add(luzRelleno);

        escena.add(
            new THREE.AmbientLight(0xffffff, 1.4)
        );

        // Rotación y zoom táctil.
        const controles = new OrbitControls(
            camara,
            renderer.domElement
        );

        controles.enableDamping = true;
        controles.dampingFactor = 0.08;
        controles.enablePan = false;
        controles.minDistance = 0.5;
        controles.maxDistance = 40;
        // El giro de izquierda a derecha ya NO mueve la cámara: gira el MODELO (ver "giro" más abajo). Así la ropa siente el movimiento
        // y se mueve con física. La cámara solo conserva el zoom y la inclinación de arriba hacia abajo.
        controles.minAzimuthAngle = 0;
        controles.maxAzimuthAngle = 0;

        // ================== GIRO DEL MODELO (mesa giratoria) ==================
        // Arrastrar fuera del cuerpo (o en modo Girar) gira el modelo; al soltar sigue girando por inercia y se frena de a poco.
        // "yaw" = lo que pide la persona; "mostrado" lo alcanza con suavidad, para que el movimiento a saltitos del dedo no haga temblar la tela.
        const giro = { yaw: 0, mostrado: 0, vel: 0, arrastrando: false, id: null, ultimoX: 0, ultimoT: 0, punteros: new Set() };
        const RAD_POR_PIXEL = 0.011;
        const VEL_GIRO_MAXIMA = 14;   // rad/s

        // ================== ARMARIO ==================
        // Qué prendas tiene puestas el cuerpo (se recuerda en el dispositivo). Las prendas están definidas en Cuerpo3DNivan.Ropa.PRENDAS.
        const armario = { puestas: { remera: true, pantalon: true } };
        try {
            const guardado = JSON.parse(localStorage.getItem("nivanArmario3D") || "null");
            if (guardado && typeof guardado === "object") {
                Object.keys(armario.puestas).forEach(function(id) { if (typeof guardado[id] === "boolean") armario.puestas[id] = guardado[id]; });
            }
        } catch (e) {}

        // Cargar los modelos: hay uno por género (mujer y hombre).
        // Se baja primero el del género elegido; el otro recién cuando la persona lo elige.
        const loader = new GLTFLoader();
        const modelos = {};              // género -> modelo ya armado
        const fallos = {};               // género -> cuándo falló la última descarga
        let modeloActual = null;         // el que se está viendo
        let generoPedido = null;         // el que se está bajando ahora
        let escalaAnterior = null;
        const anisotropia = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);

        // Piso circular bajo los pies, para ubicar la altura (se acomoda al modelo que se ve).
        const piso = new THREE.Mesh(
            new THREE.CircleGeometry(1.3, 56),
            new THREE.MeshBasicMaterial({ color: 0x1f1f22 })
        );
        piso.rotation.x = -Math.PI / 2;
        piso.visible = false;
        escena.add(piso);

        function mostrarAvisoCarga() {
            if (document.getElementById("visor3DCarga")) return;
            const aviso = document.createElement("div");
            aviso.className = "visor3DCarga";
            aviso.id = "visor3DCarga";
            aviso.textContent = "Cargando modelo 3D…";
            visor.appendChild(aviso);
        }

        function quitarAvisoCarga() {
            const aviso = document.getElementById("visor3DCarga");
            if (aviso) aviso.remove();
        }

        // Las piezas del modelo vienen con puntos repetidos en las costuras de la textura.
        // Para que la luz no muestre una raya en cada costura, las normales se calculan juntando esos puntos.
        function gruposDePuntos(posiciones) {
            const cantidad = posiciones.length / 3;
            const ids = new Uint32Array(cantidad);
            const mapa = new Map();
            for (let i = 0; i < cantidad; i++) {
                const clave = posiciones[i * 3] + "|" + posiciones[i * 3 + 1] + "|" + posiciones[i * 3 + 2];
                let id = mapa.get(clave);
                if (id === undefined) { id = mapa.size; mapa.set(clave, id); }
                ids[i] = id;
            }
            return { ids: ids, cantidad: mapa.size };
        }

        function calcularNormales(pieza) {
            const pos = pieza.posiciones, indice = pieza.indice, ids = pieza.grupos.ids;
            const acumulado = pieza.acumulado, normales = pieza.normales;
            acumulado.fill(0);
            for (let t = 0; t < indice.length; t += 3) {
                const a = indice[t] * 3, b = indice[t + 1] * 3, c = indice[t + 2] * 3;
                const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
                const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
                const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
                const g0 = ids[indice[t]] * 3, g1 = ids[indice[t + 1]] * 3, g2 = ids[indice[t + 2]] * 3;
                acumulado[g0] += nx; acumulado[g0 + 1] += ny; acumulado[g0 + 2] += nz;
                acumulado[g1] += nx; acumulado[g1 + 1] += ny; acumulado[g1 + 2] += nz;
                acumulado[g2] += nx; acumulado[g2 + 1] += ny; acumulado[g2 + 2] += nz;
            }
            for (let i = 0; i < ids.length; i++) {
                const g = ids[i] * 3;
                let nx = acumulado[g], ny = acumulado[g + 1], nz = acumulado[g + 2];
                const largo = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
                normales[i * 3] = nx / largo; normales[i * 3 + 1] = ny / largo; normales[i * 3 + 2] = nz / largo;
            }
            pieza.geometria.attributes.normal.needsUpdate = true;
        }

        // Arma un modelo a partir del archivo: cuerpo, ojos, cejas, pestañas, dientes y lengua.
        function armarModelo(genero, gltf) {

            const encontradas = {};
            gltf.scene.traverse(function(hijo) {
                if (!hijo.isMesh) return;
                const nombre = String(hijo.name || "").replace(/^m_/, "").replace(/_\d+$/, "");
                if (!encontradas[nombre]) encontradas[nombre] = hijo;
            });

            const nombres = ["cuerpo", "ojos", "cejas", "pestanas", "dientes", "lengua"];
            nombres.forEach(function(nombre) {
                if (!encontradas[nombre]) throw new Error("Al modelo le falta la pieza: " + nombre);
            });

            // Todas las piezas comparten una sola lista de posiciones: el cuerpo primero y después lo de la cabeza.
            let total = 0;
            nombres.forEach(function(nombre) { total += encontradas[nombre].geometry.attributes.position.count; });
            const original = new Float32Array(total * 3);
            const posiciones = new Float32Array(total * 3);
            let desde = 0;
            const piezas = nombres.map(function(nombre) {
                const malla = encontradas[nombre];
                const g = malla.geometry;
                const cantidad = g.attributes.position.count;
                for (let i = 0; i < cantidad; i++) {
                    original[(desde + i) * 3] = g.attributes.position.getX(i);
                    original[(desde + i) * 3 + 1] = g.attributes.position.getY(i);
                    original[(desde + i) * 3 + 2] = g.attributes.position.getZ(i);
                }
                const pieza = { nombre: nombre, malla: malla, desde: desde, cantidad: cantidad };
                desde += cantidad;
                return pieza;
            });

            // Cuánto pertenece cada punto del cuerpo a un brazo (viene guardado en el canal de color del archivo).
            const cuerpoPieza = piezas[0];
            const colores = cuerpoPieza.malla.geometry.attributes.color;
            const pesoBrazo = new Float32Array(cuerpoPieza.cantidad);
            if (colores) {
                for (let i = 0; i < cuerpoPieza.cantidad; i++) pesoBrazo[i] = colores.getX(i);
            }

            const ctx = Cuerpo3DNivan.preparar(genero, original, cuerpoPieza.cantidad, pesoBrazo);

            // Ancho de lado a lado con los brazos abiertos (para encuadrar la cámara).
            let maxX = 0;
            for (let i = 0; i < cuerpoPieza.cantidad; i++) {
                const x = Math.abs(original[i * 3]);
                if (x > maxX) maxX = x;
            }

            const grupo = new THREE.Group();
            grupo.visible = false;

            piezas.forEach(function(pieza) {
                const origen = pieza.malla;
                const geoOriginal = origen.geometry;
                const matOriginal = origen.material;

                pieza.posiciones = posiciones.subarray(pieza.desde * 3, (pieza.desde + pieza.cantidad) * 3);
                pieza.posiciones.set(original.subarray(pieza.desde * 3, (pieza.desde + pieza.cantidad) * 3));
                pieza.indice = geoOriginal.index.array;
                pieza.grupos = gruposDePuntos(pieza.posiciones);
                pieza.acumulado = new Float32Array(pieza.grupos.cantidad * 3);
                pieza.normales = new Float32Array(pieza.cantidad * 3);

                const geometria = new THREE.BufferGeometry();
                geometria.setAttribute("position", new THREE.BufferAttribute(pieza.posiciones, 3));
                geometria.setAttribute("normal", new THREE.BufferAttribute(pieza.normales, 3));
                geometria.setAttribute("uv", geoOriginal.attributes.uv);
                geometria.setIndex(geoOriginal.index);
                pieza.geometria = geometria;

                const mapa = matOriginal && matOriginal.map ? matOriginal.map : null;
                if (mapa) mapa.anisotropy = anisotropia;

                let material;
                if (pieza.nombre === "cuerpo") {
                    // Un poco más oscura que la textura pura: con las luces de la escena la piel se pasaba de clara.
                    material = new THREE.MeshStandardMaterial({ map: mapa, color: 0xdcdcdc, roughness: 0.62, metalness: 0 });
                } else if (pieza.nombre === "ojos") {
                    material = new THREE.MeshStandardMaterial({ map: mapa, roughness: 0.2, metalness: 0 });
                } else if (pieza.nombre === "cejas" || pieza.nombre === "pestanas") {
                    material = new THREE.MeshStandardMaterial({
                        map: mapa, roughness: 0.9, metalness: 0,
                        transparent: true, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide
                    });
                } else if (pieza.nombre === "dientes") {
                    material = new THREE.MeshStandardMaterial({ map: mapa, roughness: 0.4, metalness: 0 });
                } else {
                    material = new THREE.MeshStandardMaterial({ map: mapa, color: mapa ? 0xffffff : 0xc7545f, roughness: 0.5, metalness: 0 });
                }

                const malla = new THREE.Mesh(geometria, material);
                // La malla cambia de tamaño al ajustar medidas: no dejamos que la cámara la descarte.
                malla.frustumCulled = false;
                if (pieza.nombre === "cejas" || pieza.nombre === "pestanas") malla.renderOrder = 2;
                grupo.add(malla);
                pieza.malla = malla;

            });

            escena.add(grupo);

            // Forma esculpida: cuánto se corrió cada punto del cuerpo (se guarda en el dispositivo, por género).
            const desplaz = new Float32Array(cuerpoPieza.cantidad * 3);
            try {
                const guardada = JSON.parse(localStorage.getItem("nivanFormaCuerpo3D") || "{}");
                Cuerpo3DNivan.leerForma(guardada[genero], desplaz, cuerpoPieza.cantidad);
            } catch (e) {}

            const modelo = {
                genero: genero,
                desplaz: desplaz,
                baseCuerpo: new Float32Array(cuerpoPieza.cantidad * 3),
                reposo: new Float32Array(total * 3),                        // el cuerpo "quieto" (sin respirar); de acá parte cada cuadro
                respiracion: Cuerpo3DNivan.Respiracion.preparar(ctx),
                ropa: {},
                ctx: ctx,
                grupo: grupo,
                piezas: piezas,
                posiciones: posiciones,
                alturaModelo: ctx.yTope - ctx.yPies,
                centroBase: (ctx.yTope + ctx.yPies) / 2,
                anchoBrazos: maxX * 2
            };
            // Quien prefiere menos movimiento en su celular ve una respiración más suave.
            try { if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) modelo.respiracion.amp = 0.35; } catch (e) {}
            modelo.ropa = construirRopa(modelo);
            return modelo;
        }

        // Arma las prendas del armario (remera y pantalón) a partir de la malla de este cuerpo. Si una falla, el visor sigue andando sin ella.
        function construirRopa(modelo) {
            const ropa = {};
            const cuerpo = modelo.piezas[0];
            const datos = { indice: cuerpo.indice, ids: cuerpo.grupos.ids, cantidadGrupos: cuerpo.grupos.cantidad, cantidad: cuerpo.cantidad };
            Object.keys(Cuerpo3DNivan.Ropa.PRENDAS).forEach(function(id) {
                try {
                    const prenda = Cuerpo3DNivan.Ropa.construir(id, modelo.ctx, datos);
                    if (!prenda) return;
                    const geometria = new THREE.BufferGeometry();
                    geometria.setAttribute("position", new THREE.BufferAttribute(prenda.pos, 3));
                    geometria.setAttribute("normal", new THREE.BufferAttribute(prenda.nor, 3));
                    geometria.setIndex(new THREE.BufferAttribute(prenda.tri, 1));
                    const material = new THREE.MeshStandardMaterial({ color: Cuerpo3DNivan.Ropa.PRENDAS[id].color, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
                    const malla = new THREE.Mesh(geometria, material);
                    malla.frustumCulled = false;   // la tela se mueve: no dejamos que la cámara la descarte
                    malla.visible = false;
                    escena.add(malla);             // la tela se simula en coordenadas del mundo, por eso no va dentro del grupo que gira
                    ropa[id] = { prenda: prenda, malla: malla };
                } catch (errorRopa) {
                    console.error("❌ ERROR ARMANDO LA PRENDA " + id + ":", errorRopa);
                }
            });
            return ropa;
        }

        // Muestra solo las prendas puestas del modelo que se ve; al ponerse una, arranca quieta sobre el cuerpo.
        function pintarRopa() {
            Object.keys(modelos).forEach(function(g) {
                const m = modelos[g];
                Object.keys(m.ropa).forEach(function(id) {
                    const it = m.ropa[id];
                    const visible = m === modeloActual && !!armario.puestas[id];
                    if (visible && !it.malla.visible) it.prenda.reiniciar = true;
                    it.malla.visible = visible;
                });
            });
        }

        // Cuando cambia la forma del cuerpo (deslizadores, esculpido) la tela vuelve a apoyarse quieta, sin tirón.
        function reiniciarRopa(modelo) {
            Object.keys(modelo.ropa).forEach(function(id) { modelo.ropa[id].prenda.reiniciar = true; });
        }

        function pedirModelo(genero) {

            if (generoPedido === genero) return;
            // Si falló hace poco no se insiste a cada cambio de medida.
            if (fallos[genero] && Date.now() - fallos[genero] < 8000) return;

            generoPedido = genero;
            mostrarAvisoCarga();

            loader.load(
                Cuerpo3DNivan.PERFILES[genero].archivo,

                function(gltf) {

                    try {

                        modelos[genero] = armarModelo(genero, gltf);
                        generoPedido = null;
                        quitarAvisoCarga();
                        redibujar();

                    } catch (errorCuerpo) {

                        console.error("❌ ERROR ARMANDO EL CUERPO 3D:", errorCuerpo);
                        generoPedido = null;
                        falloModelo(genero, "Hubo un problema armando el modelo 3D.");
                    }

                },

                undefined,

                function(error) {

                    console.error("❌ ERROR CARGANDO EL MODELO 3D:", error);
                    generoPedido = null;
                    falloModelo(genero, "Revisá tu conexión y volvé a entrar a esta pestaña.");
                }
            );
        }

        function falloModelo(genero, detalle) {

            fallos[genero] = Date.now();

            if (modeloActual) {
                // Ya hay un modelo en pantalla: se sigue viendo ese.
                quitarAvisoCarga();
                return;
            }

            // Se vuelve a intentar la próxima vez que se entre a esta pestaña.
            visor.dataset.modelo3dIniciado = "";
            bucle3DActivo = false;
            mostrarErrorVisor3D(visor, "No se pudo cargar el modelo 3D", detalle);
        }

        // Dibuja el cuerpo del género elegido con las medidas que haya en pantalla.
        function redibujar() {

            const medidas = medidasCuerpo3DNivan();
            const genero = Cuerpo3DNivan.nombreGenero(medidas.genero);
            const modelo = modelos[genero];

            if (!modelo) {
                // Todavía no está bajado: se pide, y mientras tanto sigue el que se veía.
                pedirModelo(genero);
                return;
            }

            if (modeloActual !== modelo) {
                if (modeloActual) modeloActual.grupo.visible = false;
                modeloActual = modelo;
                modelo.grupo.visible = true;
                piso.visible = true;
                piso.scale.setScalar(modelo.ctx.k);
                piso.position.y = modelo.ctx.yPies - 0.005;
                escalaAnterior = null;          // se encuadra la cámara de nuevo para este cuerpo
                modelo.grupo.rotation.y = giro.mostrado;
                pintarRopa();
            }

            const ctx = modelo.ctx;
            // Las medidas (busto, cintura, cadera, altura) son solo de referencia: NO deforman el modelo.
            // Lo único que se aplica son los deslizadores de Musculatura y Grasa, y encima la forma esculpida con el dedo.
            const formaBase = { genero: medidas.genero, musculatura: medidas.musculatura, grasa: medidas.grasa };
            const escala = Cuerpo3DNivan.aplicar(ctx, formaBase, modelo.posiciones);

            const nCuerpo = modelo.piezas[0].cantidad * 3;
            modelo.baseCuerpo.set(modelo.posiciones.subarray(0, nCuerpo));
            for (let i = 0; i < nCuerpo; i++) modelo.posiciones[i] += modelo.desplaz[i];

            modelo.piezas.forEach(function(pieza) {
                pieza.geometria.attributes.position.needsUpdate = true;
                calcularNormales(pieza);
            });
            modelo.piezas[0].geometria.computeBoundingSphere();

            // Esta es la forma "quieta" del cuerpo: cada cuadro la respiración se calcula a partir de ella, y la ropa se apoya de nuevo.
            modelo.reposo.set(modelo.posiciones);
            modelo.respiracion.sucio = true;
            reiniciarRopa(modelo);

            // Si cambió la altura, la cámara acompaña: el cuerpo se ve del mismo tamaño
            // en pantalla salvo por la diferencia, y se conserva el zoom/giro de la persona.
            const centroY = ctx.yPies + (modelo.centroBase - ctx.yPies) * escala;

            if (escalaAnterior === null) {
                const aspecto = Math.max(0.2, camara.aspect);
                const mitadFov = THREE.MathUtils.degToRad(camara.fov / 2);
                const distAlto = (modelo.alturaModelo * 1.18) / (2 * Math.tan(mitadFov));
                const distAncho = (modelo.anchoBrazos * 1.1) / (2 * Math.tan(mitadFov) * aspecto);
                const distancia = Math.max(distAlto, distAncho);

                controles.minDistance = modelo.alturaModelo * 0.13;
                controles.maxDistance = modelo.alturaModelo * 10;
                controles.target.set(0, modelo.centroBase, 0);
                camara.position.set(0, modelo.centroBase, distancia);
                camara.near = distancia * 0.01;
                camara.far = distancia * 20;
                camara.updateProjectionMatrix();
                controles.update();
            } else if (escala !== escalaAnterior) {
                const razon = escala / escalaAnterior;
                const desvio = camara.position.clone().sub(controles.target).multiplyScalar(razon);
                controles.target.set(0, centroY, 0);
                camara.position.copy(controles.target).add(desvio);
                controles.update();
            }
            escalaAnterior = escala;
        }


        // ================== ESCULPIR: tocar una parte del cuerpo y arrastrar ==================
        // Tocar el cuerpo y arrastrar hacia afuera agranda esa parte; hacia adentro la achica. Tocar fuera del cuerpo gira el modelo.
        const RADIOS_PINCEL = [{ nombre: "Chico", f: 0.055 }, { nombre: "Mediano", f: 0.09 }, { nombre: "Grande", f: 0.145 }];
        const herr = { esculpir: true, simetria: true, radio: 1, historial: [] };
        const rayo = new THREE.Raycaster();
        let trazo = null;

        const barra = document.createElement("div");
        barra.className = "visorHerramientas";
        barra.innerHTML =
            '<button type="button" data-herr="modo"></button>' +
            '<button type="button" data-herr="pincel"></button>' +
            '<button type="button" data-herr="simetria"></button>' +
            '<button type="button" data-herr="deshacer">↩ Deshacer</button>' +
            '<button type="button" data-herr="reiniciar">⟲ Reiniciar</button>';
        visor.appendChild(barra);
        const ayuda = document.createElement("div");
        ayuda.className = "visorAyuda";
        visor.appendChild(ayuda);

        function pintarHerramientas() {
            barra.querySelector('[data-herr="modo"]').textContent = herr.esculpir ? "✏️ Esculpir" : "🔄 Girar";
            barra.querySelector('[data-herr="pincel"]').textContent = "◉ Pincel: " + RADIOS_PINCEL[herr.radio].nombre;
            barra.querySelector('[data-herr="simetria"]').textContent = "⇄ Simetría " + (herr.simetria ? "sí" : "no");
            barra.querySelector('[data-herr="deshacer"]').disabled = herr.historial.length === 0;
            ayuda.textContent = herr.esculpir
                ? "Tocá una parte del cuerpo y arrastrá hacia afuera para agrandarla o hacia adentro para achicarla. Tocá afuera del cuerpo para girar."
                : "Modo girar: arrastrá para dar la vuelta al modelo. Tocá ✏️ para volver a esculpir.";
        }

        function guardarForma() {
            try {
                const todo = JSON.parse(localStorage.getItem("nivanFormaCuerpo3D") || "{}");
                Object.keys(modelos).forEach(function(g) {
                    todo[g] = Cuerpo3DNivan.serializarForma(modelos[g].desplaz, modelos[g].piezas[0].cantidad);
                });
                localStorage.setItem("nivanFormaCuerpo3D", JSON.stringify(todo));
            } catch (e) {}
        }

        function empujarHistorial(modelo) {
            herr.historial.push({ genero: modelo.genero, desplaz: modelo.desplaz.slice() });
            if (herr.historial.length > 20) herr.historial.shift();
        }

        barra.addEventListener("click", function(e) {
            const boton = e.target.closest("button");
            if (!boton || !modeloActual) return;
            const que = boton.getAttribute("data-herr");
            if (que === "modo") herr.esculpir = !herr.esculpir;
            else if (que === "pincel") herr.radio = (herr.radio + 1) % RADIOS_PINCEL.length;
            else if (que === "simetria") herr.simetria = !herr.simetria;
            else if (que === "deshacer") {
                const ultimo = herr.historial.pop();
                if (ultimo && modelos[ultimo.genero]) {
                    modelos[ultimo.genero].desplaz.set(ultimo.desplaz);
                    redibujar();
                    guardarForma();
                }
            } else if (que === "reiniciar") {
                if (modeloActual.desplaz.some(function(v) { return v !== 0; })) {
                    empujarHistorial(modeloActual);
                    modeloActual.desplaz.fill(0);
                    redibujar();
                    guardarForma();
                }
            }
            pintarHerramientas();
        });
        pintarHerramientas();

        // Pone la forma del trazo con "valor" de arrastre y actualiza la malla en pantalla.
        function aplicarTrazo(t, valor) {
            const m = t.modelo;
            Cuerpo3DNivan.esculpir(m.desplaz, t.pincel, valor, m.alturaModelo);
            const pos = m.posiciones, base = m.baseCuerpo, d = m.desplaz, idx = t.pincel.idx;
            const reposo = m.reposo;
            for (let k = 0; k < idx.length; k++) {
                const j = idx[k] * 3;
                pos[j] = base[j] + d[j]; pos[j + 1] = base[j + 1] + d[j + 1]; pos[j + 2] = base[j + 2] + d[j + 2];
                reposo[j] = pos[j]; reposo[j + 1] = pos[j + 1]; reposo[j + 2] = pos[j + 2];   // la respiración sigue partiendo de la forma nueva
            }
            const pieza = m.piezas[0];
            pieza.geometria.attributes.position.needsUpdate = true;
            calcularNormales(pieza);
            pieza.geometria.computeBoundingSphere();
        }

        // La piel no salta a donde está el dedo: lo va alcanzando con un poco de inercia (la carne "respira" detrás del dedo).
        function actualizarTrazo() {
            if (!trazo) return;
            trazo.pendiente = false;
            const falta = trazo.cantidad - trazo.suave;
            trazo.suave = Math.abs(falta) < 1e-4 ? trazo.cantidad : trazo.suave + falta * 0.3;
            aplicarTrazo(trazo, trazo.suave);
            if (trazo.suave !== trazo.cantidad) { trazo.pendiente = true; requestAnimationFrame(actualizarTrazo); }
        }

        function terminarTrazo(cancelar) {
            if (!trazo) return;
            const t = trazo;
            trazo = null;
            controles.enabled = true;
            if (cancelar || !t.seMovio) {
                // Sin arrastre real (o con un segundo dedo): se vuelve a como estaba.
                t.modelo.desplaz.set(herr.historial.pop().desplaz);
                redibujar();
            } else {
                if (t.suave !== t.cantidad) aplicarTrazo(t, t.cantidad);   // al soltar, la forma queda justo donde llegó el dedo
                t.modelo.respiracion.sucio = true;   // la forma cambió: se recalcula qué zona respira cuánto
                guardarForma();
            }
            pintarHerramientas();
        }

        // Capturamos el toque en el visor ANTES que los controles de giro: si cae sobre el cuerpo, esculpe; si no, gira.
        visor.addEventListener("pointerdown", function(e) {
            if (e.target.closest && e.target.closest(".visorHerramientas, .visorArmario")) return;
            if (trazo && e.pointerId !== trazo.id) { terminarTrazo(true); return; }   // segundo dedo: se cancela el trazo (zoom / giro)
            if (!herr.esculpir || !modeloActual || !e.isPrimary) return;
            if (e.pointerType === "mouse" && e.button !== 0) return;

            const rect = renderer.domElement.getBoundingClientRect();
            rayo.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camara);
            const m = modeloActual;
            m.grupo.updateMatrixWorld(true);                   // el modelo puede estar girado: el rayo se prueba contra su posición actual
            const cuerpo = m.piezas[0];
            const tocados = rayo.intersectObject(cuerpo.malla, false);
            if (!tocados.length) return;                       // fuera del cuerpo: giran los controles

            const hit = tocados[0], cara = hit.face, nor = cuerpo.normales;
            const n = new THREE.Vector3(
                nor[cara.a * 3] + nor[cara.b * 3] + nor[cara.c * 3],
                nor[cara.a * 3 + 1] + nor[cara.b * 3 + 1] + nor[cara.c * 3 + 1],
                nor[cara.a * 3 + 2] + nor[cara.b * 3 + 2] + nor[cara.c * 3 + 2]
            ).normalize();
            const p = hit.point;                                // punto tocado en el mundo (para la pantalla)
            const pL = m.grupo.worldToLocal(p.clone());         // el mismo punto en el cuerpo (la normal ya está en el cuerpo): así el esculpido y la simetría andan con el modelo girado
            const centros = [{ p: [pL.x, pL.y, pL.z], n: [n.x, n.y, n.z] }];
            if (herr.simetria) centros.push({ p: [-pL.x, pL.y, pL.z], n: [-n.x, n.y, n.z] });

            const radio = m.alturaModelo * RADIOS_PINCEL[herr.radio].f;
            const pincel = Cuerpo3DNivan.calcularPincel(m.posiciones, nor, cuerpo.cantidad, centros, radio, m.desplaz);
            if (!pincel.idx.length) return;

            // Cuánto se ve la normal en pantalla: sirve para que la superficie siga al dedo.
            const nMundo = n.clone().applyQuaternion(m.grupo.quaternion);
            const a = p.clone().project(camara), b = p.clone().addScaledVector(nMundo, 0.5).project(camara);
            const dx = (b.x - a.x) * rect.width / 2, dy = -(b.y - a.y) * rect.height / 2;
            const largoPx = Math.hypot(dx, dy);
            const unidadesPorPx = 2 * camara.position.distanceTo(p) * Math.tan(THREE.MathUtils.degToRad(camara.fov / 2)) / rect.height;
            const frac = largoPx / (0.5 / unidadesPorPx);       // 0 = la normal apunta a la cámara, 1 = de costado

            empujarHistorial(m);
            controles.enabled = false;
            trazo = { id: e.pointerId, modelo: m, pincel: pincel, x0: e.clientX, y0: e.clientY, cantidad: 0, suave: 0, pendiente: false, seMovio: false,
                      dirX: dx / (largoPx || 1), dirY: dy / (largoPx || 1), frac: frac, unidadesPorPx: unidadesPorPx };
            e.stopPropagation();
            e.preventDefault();
            pintarHerramientas();
        }, true);

        window.addEventListener("pointermove", function(e) {
            if (!trazo || e.pointerId !== trazo.id) return;
            const mx = e.clientX - trazo.x0, my = e.clientY - trazo.y0;
            if (!trazo.seMovio && Math.hypot(mx, my) < 3) return;
            trazo.seMovio = true;
            if (trazo.frac > 0.35) {
                // La normal se ve de costado: se sigue su dirección en pantalla (la piel acompaña al dedo).
                trazo.cantidad = (mx * trazo.dirX + my * trazo.dirY) * trazo.unidadesPorPx / trazo.frac;
            } else {
                // La normal apunta a la cámara: arrastrar hacia arriba agranda, hacia abajo achica.
                trazo.cantidad = -my * trazo.unidadesPorPx;
            }
            if (!trazo.pendiente) { trazo.pendiente = true; requestAnimationFrame(actualizarTrazo); }
            e.preventDefault();
        }, { passive: false });
        window.addEventListener("pointerup", function(e) { if (trazo && e.pointerId === trazo.id) terminarTrazo(false); });
        window.addEventListener("pointercancel", function(e) { if (trazo && e.pointerId === trazo.id) terminarTrazo(true); });

        // ================== ARMARIO: botones para ponerse / sacarse las prendas ==================
        // (Mini armario dentro del visor. Si el armario de la app quiere manejar las prendas, usa window.Armario3DNivan, más abajo.)
        if (!document.getElementById("estiloVisorArmarioNivan")) {
            const estilo = document.createElement("style");
            estilo.id = "estiloVisorArmarioNivan";
            estilo.textContent =
                ".visorArmario{position:absolute;top:8px;left:8px;z-index:6;display:flex;flex-direction:column;align-items:flex-start;gap:6px;pointer-events:none}" +
                ".visorArmario span{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:rgba(255,255,255,.6);padding-left:4px}" +
                ".visorArmario button{pointer-events:auto;font:inherit;font-size:12px;line-height:1;color:#fff;background:rgba(20,20,22,.72);border:1px solid rgba(255,255,255,.2);border-radius:999px;padding:7px 11px;cursor:pointer;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}" +
                ".visorArmario button[aria-pressed=true]{background:#fff;color:#111;border-color:#fff}";
            document.head.appendChild(estilo);
        }
        try { if (getComputedStyle(visor).position === "static") visor.style.position = "relative"; } catch (e) {}
        const barraArmario = document.createElement("div");
        barraArmario.className = "visorArmario";
        barraArmario.innerHTML = "<span>Armario</span>" + Object.keys(Cuerpo3DNivan.Ropa.PRENDAS).map(function(id) {
            return '<button type="button" data-prenda="' + id + '"></button>';
        }).join("");
        visor.appendChild(barraArmario);

        function pintarBotonesArmario() {
            barraArmario.querySelectorAll("button").forEach(function(boton) {
                const id = boton.getAttribute("data-prenda"), info = Cuerpo3DNivan.Ropa.PRENDAS[id];
                boton.textContent = info.icono + " " + info.nombre;
                boton.setAttribute("aria-pressed", armario.puestas[id] ? "true" : "false");
            });
        }

        function cambiarPrenda(id, valor) {
            if (!Object.prototype.hasOwnProperty.call(armario.puestas, id)) return false;
            armario.puestas[id] = !!valor;
            try { localStorage.setItem("nivanArmario3D", JSON.stringify(armario.puestas)); } catch (e) {}
            pintarRopa();
            pintarBotonesArmario();
            try { window.dispatchEvent(new CustomEvent("armario3d:cambio", { detail: Object.assign({}, armario.puestas) })); } catch (e) {}
            return true;
        }

        barraArmario.addEventListener("click", function(e) {
            const boton = e.target.closest("button");
            if (boton) cambiarPrenda(boton.getAttribute("data-prenda"), !armario.puestas[boton.getAttribute("data-prenda")]);
        });
        pintarBotonesArmario();

        // Para que el armario de la app maneje las prendas: Armario3DNivan.prendas, .estaPuesta(id), .ponerse(id), .sacarse(id), .alternar(id).
        // Cada cambio avisa con el evento "armario3d:cambio" (detail = { remera: true/false, pantalon: true/false }).
        window.Armario3DNivan = {
            prendas: Object.keys(Cuerpo3DNivan.Ropa.PRENDAS).map(function(id) {
                const info = Cuerpo3DNivan.Ropa.PRENDAS[id];
                return { id: id, nombre: info.nombre, icono: info.icono };
            }),
            estaPuesta: function(id) { return !!armario.puestas[id]; },
            ponerse: function(id) { return cambiarPrenda(id, true); },
            sacarse: function(id) { return cambiarPrenda(id, false); },
            alternar: function(id) { return cambiarPrenda(id, !armario.puestas[id]); }
        };

        // ================== GIRO CON EL DEDO ==================
        // Un dedo fuera del cuerpo (o en modo Girar) gira el modelo; dos dedos hacen zoom (lo maneja OrbitControls).
        const lienzo = renderer.domElement;
        lienzo.addEventListener("pointerdown", function(e) {
            giro.punteros.add(e.pointerId);
            if (giro.punteros.size > 1) { giro.arrastrando = false; return; }
            if (e.pointerType === "mouse" && e.button !== 0) return;
            giro.arrastrando = true;
            giro.id = e.pointerId;
            giro.ultimoX = e.clientX;
            giro.ultimoT = performance.now();
            giro.vel = 0;
        });
        window.addEventListener("pointermove", function(e) {
            if (!giro.arrastrando || e.pointerId !== giro.id) return;
            const ahora = performance.now();
            const rad = (e.clientX - giro.ultimoX) * RAD_POR_PIXEL;
            const v = rad / (Math.max(1, ahora - giro.ultimoT) / 1000);
            giro.yaw += rad;
            giro.vel = giro.vel * 0.6 + v * 0.4;
            giro.ultimoX = e.clientX;
            giro.ultimoT = ahora;
        });
        function soltarGiro(e) {
            giro.punteros.delete(e.pointerId);
            if (giro.arrastrando && e.pointerId === giro.id) {
                giro.arrastrando = false;
                // Si el dedo estaba quieto al soltar, no sigue girando; si lo soltó en movimiento, gira por inercia.
                if (performance.now() - giro.ultimoT > 90) giro.vel = 0;
                giro.vel = Math.max(-VEL_GIRO_MAXIMA, Math.min(VEL_GIRO_MAXIMA, giro.vel));
            }
        }
        window.addEventListener("pointerup", soltarGiro);
        window.addEventListener("pointercancel", soltarGiro);

        // ================== MOVIMIENTO DE CADA CUADRO ==================
        // Gira el modelo, lo hace respirar y mueve la ropa (con la inercia del giro y de la respiración).
        function moverModelo(dt) {
            if (!giro.arrastrando && giro.vel !== 0) {
                giro.yaw += giro.vel * dt;
                giro.vel *= Math.exp(-dt * 1.8);               // se frena sola, como una mesa giratoria
                if (Math.abs(giro.vel) < 0.03) giro.vel = 0;
            }
            giro.mostrado += (giro.yaw - giro.mostrado) * (1 - Math.exp(-dt * 22));
            if (Math.abs(giro.yaw - giro.mostrado) < 1e-5) giro.mostrado = giro.yaw;
            const m = modeloActual;
            if (!m) return;
            m.grupo.rotation.y = giro.mostrado;

            // Respiración y balanceo en reposo.
            const resp = m.respiracion;
            if (resp.sucio) Cuerpo3DNivan.Respiracion.pesos(resp, m.reposo);
            Cuerpo3DNivan.Respiracion.avanzar(resp, dt);
            Cuerpo3DNivan.Respiracion.aplicar(resp, m.reposo, m.posiciones);
            for (let i = 0; i < m.piezas.length; i++) m.piezas[i].geometria.attributes.position.needsUpdate = true;

            // Ropa: sigue al cuerpo (ya respirando) y le llega la inercia.
            const normalesCuerpo = m.piezas[0].normales;
            Object.keys(m.ropa).forEach(function(id) {
                if (!armario.puestas[id]) return;
                const it = m.ropa[id];
                if (Cuerpo3DNivan.Ropa.actualizar(it.prenda, m.posiciones, normalesCuerpo, giro.mostrado, dt)) {
                    it.malla.geometry.attributes.position.needsUpdate = true;
                    it.malla.geometry.attributes.normal.needsUpdate = true;
                }
            });
        }

        cuerpo3DEstado = { redibujar: redibujar };
        redibujar();

        let ultimoCuadro = 0;

        function animar() {

            // Si el usuario salió de la pestaña "Medidas",
            // dejamos de pedir frames: no seguimos gastando
            // CPU/GPU en segundo plano.
            if (!bucle3DActivo) return;

            requestAnimationFrame(animar);

            const ahora = performance.now();
            let dt = ultimoCuadro ? (ahora - ultimoCuadro) / 1000 : 1 / 60;
            ultimoCuadro = ahora;
            if (dt > 0.1) dt = 1 / 60;   // volvió de otra pestaña o se trabó: no se simula un salto enorme

            moverModelo(dt);

            controles.update();

            renderer.render(
                escena,
                camara
            );
        }

        // Exponemos funciones simples para pausar/reanudar
        // el bucle de render desde cambiarPagina().
        window.reanudarBucle3D = function() {
            if (bucle3DActivo) return;
            bucle3DActivo = true;
            ultimoCuadro = 0;
            animar();
        };

        window.pausarBucle3D = function() {
            bucle3DActivo = false;
        };

        bucle3DListo = true;
        bucle3DActivo = true;
        animar();

        // El cuerpo se ajusta cuando se mueven los deslizadores de Musculatura y Grasa (las medidas escritas son solo de referencia).
        ["sliderMusculatura", "sliderGrasaCorporal"].forEach(function(id) {
            const campo = document.getElementById(id);
            if (campo) campo.addEventListener("input", actualizarCuerpo3D);
        });

        function ajustarVisor3D() {

            const nuevoAncho =
                Math.max(1, visor.clientWidth);

            const nuevoAlto =
                Math.max(1, visor.clientHeight);

            camara.aspect =
                nuevoAncho / nuevoAlto;

            camara.updateProjectionMatrix();

            renderer.setSize(
                nuevoAncho,
                nuevoAlto,
                false
            );
        }

        window.addEventListener(
            "resize",
            ajustarVisor3D
        );

        // El visor arranca dentro de una pestaña oculta (display:none),
        // así que al iniciar mide 0x0. Con ResizeObserver detectamos
        // el instante en que el contenedor pasa a tener tamaño real
        // (por ejemplo, al abrir la pestaña "Medidas") y reajustamos
        // la cámara y el renderer en ese momento, no solo al mover
        // la ventana del navegador.
        if (typeof ResizeObserver !== "undefined") {

            const observadorVisor3D = new ResizeObserver(
                ajustarVisor3D
            );

            observadorVisor3D.observe(visor);
        }

    } catch (error) {

        console.error(
            "❌ NO SE PUDO INICIAR EL VISOR 3D:",
            error
        );

        visor.dataset.modelo3dIniciado = "";
        bucle3DActivo = false;
        mostrarErrorVisor3D(visor, "No se pudo iniciar el visor 3D", "Revisá tu conexión y volvé a entrar a esta pestaña.");
    }
}

// ==============================
// DESLIZAR ENTRE PESTAÑAS (como IG): funciona en todas las
// pestañas de abajo. Deslizar a la izquierda avanza a la
// siguiente pestaña; deslizar a la derecha vuelve a la anterior,
// y desde Home abre el panel de Configuración (las tres rayitas).
// ==============================
const ORDEN_PESTANAS_SWIPE = [
    'paginaHome',
    'paginaBuscador',
    'paginaMedidas',
    'paginaNotificaciones',
    'paginaPerfil'
];

function hayModalAbiertoSwipeNivan() {
    const selectores = [
        '.pantallaCompleta.abierta',
        '#modalCuenta.abierto',
        '#overlayPosteoFeedNivan.abierto',
        '#overlayDocumentacionNivan.abierto',
        '#overlayAccionChatNivan.abierto',
        '#modalRuedaColor.abierto',
        '#modalProducto.abierto',
        '#overlayCalifNivan.abierto',
        '#overlayChatNivan.abierto',
        '#overlayCompartirNivan.abierto',
        '#overlayEditorCarrito.abierto',
        '#overlayListaChatsNivan.abierto',
        '#overlayPosteoPerfil.abierto',
        '#overlayPreguntaVendedor.abierto',
        '#overlayReporteNivan.abierto',
        '#overlayConfirmacionNivan.abierto',
        '#carrito.abierto'
    ];

    return selectores.some(function(sel) {
        return document.querySelector(sel);
    });
}

// Si el toque arranca dentro de algo que ya se desliza/scrollea
// horizontalmente por su cuenta (carrusel de anuncios, galería de
// fotos del producto, filtros de categorías, modelo 3D y sus deslizadores), dejamos que ese
// elemento maneje el gesto y no cambiamos de pestaña.
function empiezaEnScrollHorizontalPropioNivan(el) {
    // El modelo 3D (girarlo con el dedo), los deslizadores de Musculatura / Grasa y el panel de medidas
    // usan el gesto horizontal para lo suyo: ahí nunca se cambia de pestaña.
    if (el && el.closest && el.closest('#visor3D, .medidasEscena, .controlesCuerpo, input[type="range"]')) return true;

    let nodo = el;
    let saltos = 0;

    while (nodo && nodo !== document.body && saltos < 8) {
        if (nodo.id === 'carruselAnuncios') return true;

        if (nodo.scrollWidth > nodo.clientWidth + 2) {
            const estilo = getComputedStyle(nodo);
            if (estilo.overflowX === 'auto' || estilo.overflowX === 'scroll') return true;
        }

        nodo = nodo.parentElement;
        saltos++;
    }

    return false;
}

let inicioXSwipeTabsNivan = 0;
let inicioYSwipeTabsNivan = 0;
let empiezaEnScrollPropioSwipeTabsNivan = false;

document.addEventListener('touchstart', function(e) {
    if (!e.touches || e.touches.length !== 1) return;

    inicioXSwipeTabsNivan = e.touches[0].clientX;
    inicioYSwipeTabsNivan = e.touches[0].clientY;
    empiezaEnScrollPropioSwipeTabsNivan = empiezaEnScrollHorizontalPropioNivan(e.target);
}, { passive: true });

document.addEventListener('touchend', function(e) {
    if (empiezaEnScrollPropioSwipeTabsNivan) return;
    if (!e.changedTouches || e.changedTouches.length !== 1) return;

    const finalX = e.changedTouches[0].clientX;
    const finalY = e.changedTouches[0].clientY;
    const deltaX = finalX - inicioXSwipeTabsNivan;
    const deltaY = finalY - inicioYSwipeTabsNivan;

    const UMBRAL_SWIPE_TABS = 70;
    if (Math.abs(deltaX) < UMBRAL_SWIPE_TABS) return;
    if (Math.abs(deltaX) < Math.abs(deltaY) * 1.5) return;

    const panelMiPerfilEl = document.getElementById('panelMiPerfilNivan');
    if (panelMiPerfilEl && panelMiPerfilEl.classList.contains('abierto')) {
        // Con "Mi perfil" abierto, deslizar a la derecha lo cierra.
        if (deltaX > 0) cerrarMiPerfilNivan();
        return;
    }

    const panelPerfilLateralEl = document.getElementById('panelPerfilLateral');
    const panelConfigAbierto = panelPerfilLateralEl && panelPerfilLateralEl.classList.contains('abierto');

    if (panelConfigAbierto) {
        // Con Configuración ya abierta, deslizar a la izquierda la cierra.
        if (deltaX < 0) cerrarPerfilLateral();
        return;
    }

    if (hayModalAbiertoSwipeNivan()) return;

    const paginaActivaEl = document.querySelector('.pagina.activa');
    if (!paginaActivaEl) return;

    const indice = ORDEN_PESTANAS_SWIPE.indexOf(paginaActivaEl.id);
    if (indice === -1) return;

    if (deltaX > 0) {
        // Deslizar a la derecha: pestaña anterior, o Configuración desde Home.
        if (paginaActivaEl.id === 'paginaHome') {
            abrirPerfilLateral();
        } else if (indice > 0) {
            irAPagina(ORDEN_PESTANAS_SWIPE[indice - 1]);
        }
    } else if (indice < ORDEN_PESTANAS_SWIPE.length - 1) {
        // Deslizar a la izquierda: siguiente pestaña.
        irAPagina(ORDEN_PESTANAS_SWIPE[indice + 1]);
    }
}, { passive: true });

// Al abrir la app: contador del círculo rojo de la foto de perfil.
try { actualizarBadgePerfilNivan(); } catch (e) {}

// Si llegan avisos desde otra pestaña/dispositivo, se actualiza solo.
window.addEventListener("storage", function() {
    try { actualizarBadgePerfilNivan(); } catch (e) {}
});
document.addEventListener("visibilitychange", function() {
    if (!document.hidden) { try { actualizarBadgePerfilNivan(); } catch (e) {} }
});

