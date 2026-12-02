
    // ==============================
    // PAÍS Y MONEDA
    // ==============================
    // Solo hay dos países. Cada uno tiene su moneda y su precio máximo por prenda.
    const PAISES_NIVAN = {
        AR: { nombre: "Argentina", bandera: "🇦🇷", moneda: "Pesos argentinos", simbolo: "ARS", iva: 21, precioMaximo: 250000, ejemploPrecio: "45.000", ejemploPresupuesto: "80000", urlDefensaConsumidor: "https://www.argentina.gob.ar/produccion/defensadelconsumidor" },
        UY: { nombre: "Uruguay", bandera: "🇺🇾", moneda: "Pesos uruguayos", simbolo: "UYU", iva: 22, precioMaximo: 7000, ejemploPrecio: "1.500", ejemploPresupuesto: "3000", urlDefensaConsumidor: "https://www.gub.uy/tramites/consulta-reclamo-yo-denuncia-materia-defensa-consumidor" }
    };

    // País elegido en este dispositivo ("AR", "UY" o null si todavía no eligió).
    function paisNivan() {
        try {
            const guardado = localStorage.getItem("nivanPais");
            return PAISES_NIVAN[guardado] ? guardado : null;
        } catch (e) {
            return null;
        }
    }

    function datosPaisNivan(pais) {
        return PAISES_NIVAN[pais || paisNivan() || "AR"] || PAISES_NIVAN.AR;
    }

    // Documento de identidad según el país: "DNI" (Argentina) o "cédula de identidad" (Uruguay).
    // Con mayuscula = true devuelve "DNI" / "Cédula de identidad" (para títulos y etiquetas).
    function nombreDocumentoNivan(mayuscula) {
        const texto = (paisNivan() || "AR") === "UY" ? "cédula de identidad" : "DNI";
        return mayuscula ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto;
    }

    // Precio sin impuestos nacionales: el precio publicado es el final (con IVA
    // incluido), así que el neto es precio / (1 + IVA). AR 21 %, UY 22 %.
    function precioSinImpuestosNivan(precio, pais) {
        const iva = datosPaisNivan(pais).iva || 0;
        return Math.round(Number(precio) / (1 + iva / 100));
    }

    function textoSinImpuestosNivan(precio, pais) {
        return "Precio sin impuestos nacionales: " +
            simboloMonedaNivan(pais) + precioSinImpuestosNivan(precio, pais).toLocaleString("es-AR");
    }

    // Para mostrar antes de un número, con espacio: "ARS 45.000" / "UYU 1.500".
    function simboloMonedaNivan(pais) {
        return datosPaisNivan(pais).simbolo + " ";
    }

    // Si todavía no eligió país, el cartel se muestra de inmediato y tapa toda la app.
    (function() {
        if (paisNivan()) return;
        const cartel = document.getElementById("selectorPaisNivan");
        if (cartel) cartel.classList.add("visible");
    })();

    // VARIABLES

    let carrito = (function() {
        try {
            const guardado = leerJSONNivan('nivanCarrito', []);
            return Array.isArray(guardado) ? guardado : [];
        } catch (e) {
            return [];
        }
    })();

    function guardarCarritoNivan() {
        try {
            localStorage.setItem('nivanCarrito', JSON.stringify(carrito));
        } catch (e) {}
    }
  
  let favoritos = (function() {
      try {
          const guardados = leerJSONNivan('nivanFavoritos', []);
          return Array.isArray(guardados) ? guardados : [];
      } catch (e) {
          return [];
      }
  })();

    let productos = [];

    // ORDEN Y RESULTADOS ACTUALES DEL BUSCADOR
    let ordenActual = "relevancia";
    let resultadosBuscadorActuales = productos;


    // ==============================
    // ETIQUETAS DE TIPO DE VENTA
    // ==============================
    // La etiqueta aparece debajo del nombre de la tienda y sale del tipo
    // de trabajo que esa tienda tildó en "¿Qué tipo de trabajo tenés?".
    // - "A medida": se muestra en todas las ventas que tienen disponible
    //   la opción a medida.
    // - "Talle estándar": se muestra solo si la tienda es revendedora o
    //   la prenda es de reventa.

    const etiquetasVendedor = {
        aMedida: {
            texto: "A medida"
        },

        talleEstandar: {
            texto: "Talle estándar",
            descripcion: "Vende ropa ya hecha, en talles estándar."
        }
    };

    // Tipos de trabajo que tildó la tienda de una publicación. Las
    // publicaciones guardadas antes del cambio de nombre usaban otro campo.
    function obtenerTiposTrabajoProducto(producto) {
        if (Array.isArray(producto.tiposTrabajoTienda)) return producto.tiposTrabajoTienda;
        return Array.isArray(producto.rolesTienda) ? producto.rolesTienda : [];
    }

    function productoTieneAMedida(producto) {
        const talles = Array.isArray(producto.talles) ? producto.talles : [];

        const ofreceAMedida = talles.some(function(talle) {
            return String(talle).toLowerCase() === "a medida";
        });

        // Una prenda de reventa nunca ofrece a medida, aunque figure en la lista.
        return ofreceAMedida && !actuaComoRevendedorEnPublicacion(producto);
    }

    // ==============================
    // INSIGNIA OFICIAL DE NIVAN
    // ==============================
    // Tilde azul y negro que brilla y se mueve. Solo la tiene la cuenta oficial.
    // El servidor marca "insignia" en los perfiles públicos; el correo sirve para la cuenta propia.
    const EMAILS_INSIGNIA_NIVAN = ["nivanatelier@gmail.com"];

    function usuarioTieneInsigniaNivan(usuario) {
        if (!usuario) return false;
        if (usuario.insignia === true) return true;
        return EMAILS_INSIGNIA_NIVAN.indexOf(String(usuario.email || "").toLowerCase()) >= 0;
    }

    function insigniaNivanHTML(usuario) {
        if (!usuarioTieneInsigniaNivan(usuario)) return "";
        return `<span class="insigniaNivan" role="img" aria-label="Cuenta oficial verificada de NIVAN" title="Cuenta oficial verificada de NIVAN"><i class="insigniaNivanForma"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.5l3.6 3.6 7.4-7.7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></i></span>`;
    }

    // ¿La publicación es de una cuenta oficial de NIVAN (AR o UY)? Esas tarjetas llevan el color violeta eléctrico, que no usa nadie más.
    function esProductoOficialNivan(producto) {
        if (!producto || !producto.vendedorId) return false;
        const dueno = obtenerUsuariosNivan().find(function(u) { return u && u.id === producto.vendedorId; });
        return usuarioTieneInsigniaNivan(dueno);
    }

    // AVISO "Nueva colección disponible ya": aparece en el Home cada vez que la cuenta oficial publica algo nuevo.
    // Dura 48 horas desde que se publicó; la persona también puede cerrarlo, y vuelve a salir con la próxima publicación.
    const DURACION_AVISO_NUEVO_NIVAN = 48 * 60 * 60 * 1000;
    const CLAVE_AVISO_NUEVO_CERRADO = "nivanAvisoNuevoCerrado";

    function actualizarAvisoNuevoNivan() {
        const caja = document.getElementById("avisoNuevoNivan");
        if (!caja) return;
        const ocultar = function() { caja.style.display = "none"; caja.innerHTML = ""; };
        let ultimo = null;
        productos.forEach(function(p) {
            if (!p || !p.fechaCreacion || p.coleccionNivan !== true || p.activo === false) return;   // solo outfits de la Colección NIVAN
            if (!ultimo || p.fechaCreacion > ultimo.fechaCreacion) ultimo = p;
        });
        if (!ultimo || (Date.now() - ultimo.fechaCreacion) > DURACION_AVISO_NUEVO_NIVAN) return ocultar();
        let cerrado = "";
        try { cerrado = localStorage.getItem(CLAVE_AVISO_NUEVO_CERRADO) || ""; } catch (e) {}
        if (cerrado === String(ultimo.id)) return ocultar();
        caja.innerHTML = `<div class="avisoNuevoOficialTexto"><strong>✨ Nueva colección disponible ya</strong><span>${escaparHTMLNivan(ultimo.nombre || "Mirá los outfits de NIVAN")}</span></div>`
            + `<button type="button" class="avisoNuevoOficialCerrar" aria-label="Cerrar aviso">✕</button>`;
        caja.style.display = "";
        caja.onclick = function() { if (typeof abrirColeccionNivan === "function") abrirColeccionNivan(); else abrirProducto(ultimo.id); };   // lleva a la Colección NIVAN
        caja.querySelector(".avisoNuevoOficialCerrar").onclick = function(ev) {
            ev.stopPropagation();
            try { localStorage.setItem(CLAVE_AVISO_NUEVO_CERRADO, String(ultimo.id)); } catch (e) {}
            ocultar();
        };
    }

    function insigniaVendedorProductoHTML(producto) {
        if (!producto || !producto.vendedorId) return "";
        const dueno = obtenerUsuariosNivan().find(function(u) { return u && u.id === producto.vendedorId; });
        return insigniaNivanHTML(dueno);
    }

    // "Vendido por <nombre> ✓": la última palabra del nombre y el tilde van pegados. Si no entran en el renglón,
    // bajan juntos al siguiente (así el tilde nunca queda solo y separado del nombre).
    function vendidoPorHTMLNivan(producto) {
        const nombre = String(obtenerNombreVendedorProducto(producto));
        const corte = nombre.lastIndexOf(" ");
        const inicio = corte >= 0 ? nombre.slice(0, corte + 1) : "";
        const ultima = corte >= 0 ? nombre.slice(corte + 1) : nombre;
        return "Vendido por " + inicio + '<span class="nombreConInsigniaNivan">' + ultima + insigniaVendedorProductoHTML(producto) + "</span>";
    }

    // opciones.sinAMedida: en el detalle de la publicación no se muestra la etiqueta "A medida"
    // (ese dato ya está en la elección de talle).
    function obtenerEtiquetaVendedorHTML(producto, opciones) {
        const etiquetas = [];

        if (productoTieneAMedida(producto) && !(opciones && opciones.sinAMedida)) {
            etiquetas.push(etiquetasVendedor.aMedida);
        }

        if (actuaComoRevendedorEnPublicacion(producto)) {
            etiquetas.push(etiquetasVendedor.talleEstandar);
        }

        return etiquetas
            .map(function(etiqueta) {
                return `
                    <span class="etiquetaVendedor">${etiqueta.texto}</span>
                    ${etiqueta.descripcion ? `<p class="descripcionEtiquetaVendedor">${etiqueta.descripcion}</p>` : ""}
                `;
            })
            .join("");
    }

    // ==============================
    // ETIQUETAS DESTACADAS (Nuevo / Última unidad)
    // ==============================
    // No rediseña la tarjeta: solo agrega chips sobre la imagen para
    // ayudar a destacar publicaciones sin tocar el resto del layout.

    function esProductoNuevo(producto) {
        if (producto.nuevo === true) return true;

        if (producto.fechaCreacion) {
            const catorceDiasEnMs = 14 * 24 * 60 * 60 * 1000;
            return (Date.now() - producto.fechaCreacion) < catorceDiasEnMs;
        }

        return false;
    }

    function obtenerBadgesDestacadosHTML(producto, esAnuncio) {
        const badges = [];

        // Las tiendas destacadas ya no llevan cartel: sus tarjetas se ven en dorado.
        // Solo se rotula "Publicidad" a las que están ocupando un lugar de publicidad arriba del feed.
        if (esAnuncio) {
            badges.push('<span class="badgeDestacado tiendaDestacada">Publicidad</span>');
        }

        // "Nuevo" va como sello en letra cursiva (sin cartel): al abrir la app entra desde el medio de la foto y se acomoda abajo a la derecha.
        let sello = "";
        if (esProductoNuevo(producto)) {
            sello = `<span class="selloNuevoNivan${selloNuevoDebeAnimarNivan() ? " animar" : ""}">Nuevo</span>`;
        }

        if (producto.stock === 1) {
            badges.push('<span class="badgeDestacado ultimaUnidad">Última unidad</span>');
        }

        return sello + (badges.length ? `<div class="etiquetasDestacadas">${badges.join("")}</div>` : "");
    }

    // La animación del sello se ve al entrar a la app: las tarjetas que se dibujan en los primeros segundos la hacen; después quedan quietas.
    let selloNuevoDesdeNivan = 0;
    function selloNuevoDebeAnimarNivan() {
        if (!selloNuevoDesdeNivan) selloNuevoDesdeNivan = Date.now();
        return Date.now() - selloNuevoDesdeNivan < 4000;
    }

    // COMPONENTE / MOSTRAR PRODUCTOS

    function mostrarProductos(lista, idContenedor = "productos") {

        const contenedor = document.getElementById(idContenedor);
        if (idContenedor === "productos") actualizarAvisoNuevoNivan();

        // Solo el listado completo del Home lleva "Más vendidos / Tendencia"
        // y "Recomendados para vos" intercalados. Antes de limpiar la grilla
        // se devuelven al depósito para no perderlos.
        const esHomeCompleto = idContenedor === "productos" && lista === productos;

        // Los outfits de la Colección NIVAN solo se muestran en su propia sección (js/45-coleccion-nivan.js).
        if (idContenedor !== "productosColeccionNivan") lista = lista.filter(function(p) { return !(p && p.coleccionNivan); });

        // Las tiendas con plan "Tienda destacada" salen primero en el Home y en la búsqueda rápida.
        if (idContenedor === "productos") lista = priorizarDestacadosNivan(lista);
        const deposito = document.getElementById("depositoFeedsHome");
        const bloqueFeed = document.getElementById("feedNivan");
        const bloqueRecomendados = document.getElementById("recomendadosNivan");

        if (idContenedor === "productos" && deposito && bloqueFeed && bloqueRecomendados) {
            deposito.appendChild(bloqueFeed);
            deposito.appendChild(bloqueRecomendados);
        }

        contenedor.innerHTML = "";

        if (idContenedor === "productosBusqueda" && lista.length === 0) {
            contenedor.innerHTML = `<p class="sinResultadosBuscador">${
                hayFiltrosBuscadorActivos()
                    ? "No hay publicaciones con esos filtros."
                    : "No encontramos publicaciones."
            }</p>`;
            return;
        }

        let feedInsertado = false;
        let recomendadosInsertados = false;

        for (const [indiceTarjeta, producto] of lista.entries()) {

            const tarjeta = document.createElement("article");

            tarjeta.classList.add("producto");

            // Todas las publicaciones de una tienda con plan "Tienda destacada" salen en dorado animado.
            // La cuenta oficial de NIVAN va en violeta eléctrico y tiene prioridad sobre el dorado.
            if (esProductoOficialNivan(producto)) tarjeta.classList.add("productoOficialNivan");
            else if (tiendaDestacadaNivan(producto.vendedorId)) tarjeta.classList.add("productoDorado");

            const esAnuncioArriba = idsAnunciosMarketplaceNivan.has(producto.id)
                && (idContenedor === "productos" || (idContenedor === "productosBusqueda" && ordenActual === "relevancia"));

            // Tocando cualquier parte de la tarjeta se abre la publicación.
            // Los botones/enlaces internos usan stopPropagation para
            // que hagan su propia acción sin abrir el producto también.
            tarjeta.style.cursor = "pointer";
            tarjeta.onclick = function() {
                abrirProducto(producto.id);
            };

            tarjeta.innerHTML = `
<button type="button"
    class="favoritoProductoBtn ${favoritos.includes(producto.id) ? 'activo' : ''}"
    onclick="event.stopPropagation(); toggleFavorito(${producto.id})"
>
    ${favoritos.includes(producto.id) ? '♥' : '♡'}
</button>
<button type="button"
    class="compartirProductoBtn"
    onclick="event.stopPropagation(); compartirProducto(${producto.id})"
>
    <img src="/img/imgur-0lomIQh.png" alt="Compartir">
</button>
                <div class="imagenProductoWrap">
                    <img
        src="${escaparHTMLNivan(urlImagenNivan(producto.imagen))}"${atributosImagenNivan()}
        alt="${escaparHTMLNivan(producto.nombre)}"
    >
                    ${obtenerBadgesDestacadosHTML(producto, esAnuncioArriba)}
                </div>

                <div class="productoInfo">

                    <h3>
    ${escaparHTMLNivan(producto.nombre)}
</h3>

                    ${producto.marca ? `<p class="marcaProducto">${escaparHTMLNivan(producto.marca)}</p>` : ""}

                    <p class="precio">
                        ${simboloMonedaNivan(producto.pais)}${producto.precio.toLocaleString("es-AR")}
                    </p>

                    <p class="vendedor vendedorClickeable" onclick="event.stopPropagation(); abrirPerfilVendedorDesdeProducto(${producto.id})">
                        ${vendidoPorHTMLNivan(producto)}
                    </p>

                    ${obtenerEtiquetaVendedorHTML(producto)}

                    <div class="filaBotonesProducto">
                        <button type="button" class="botonComprarRapidoNivan" onclick="event.stopPropagation(); comprarAhoraNivan(${producto.id})">
                            Comprar
                        </button>
                        <button type="button" onclick="event.stopPropagation(); agregarAlCarrito(${producto.id})">
                            Agregar al carrito
                        </button>
                    </div>

                </div>
            `;

            contenedor.appendChild(tarjeta);

            if (esHomeCompleto && bloqueFeed && bloqueRecomendados) {
                // 3 publicaciones por fila: el feed va después de 2 filas
                // y los recomendados después de 4 filas.
                if (indiceTarjeta === 5) {
                    contenedor.appendChild(bloqueFeed);
                    feedInsertado = true;
                }
                if (indiceTarjeta === 11) {
                    contenedor.appendChild(bloqueRecomendados);
                    recomendadosInsertados = true;
                }
            }
        }

        // Si hay menos publicaciones que las necesarias, quedan al final.
        if (esHomeCompleto && bloqueFeed && bloqueRecomendados) {
            if (!feedInsertado) contenedor.appendChild(bloqueFeed);
            if (!recomendadosInsertados) contenedor.appendChild(bloqueRecomendados);

            renderizarFeedNivan();
            renderizarRecomendadosNivan();
        }
    }

// ORDENAR RESULTADOS

function ordenarProductos(lista, criterio) {
    // Todos los resultados del buscador pasan por acá, así que los
    // filtros de precio, talle y color se aplican siempre.
    const copia = lista.filter(pasaFiltrosBuscador);

    if (criterio === "relevancia") return priorizarDestacadosNivan(copia);

    if (criterio === "precio_asc") {
        copia.sort(function(a, b) { return a.precio - b.precio; });
    } else if (criterio === "precio_desc") {
        copia.sort(function(a, b) { return b.precio - a.precio; });
    } else if (criterio === "nuevos") {
        copia.sort(function(a, b) { return b.id - a.id; });
    }

    return copia;
}

function cambiarOrden(criterio) {
    ordenActual = criterio;
    mostrarProductos(ordenarProductos(resultadosBuscadorActuales, ordenActual), "productosBusqueda");
}

// FILTRAR POR CATEGORÍA

function filtrarCategoria(categoria, boton) {

    const botones =
        document.querySelectorAll(".categoriaBtn");

    botones.forEach(function(btn) {
        btn.classList.remove("activo");
    });

    boton.classList.add("activo");

    if (categoria !== "Todo") registrarBusquedaNivan(categoria.toLowerCase());

    if (categoria === "Todo") {

        resultadosBuscadorActuales = productos;

    } else {

        resultadosBuscadorActuales =
            productos.filter(function(producto) {

                return producto.categoria === categoria;

            });
    }

    mostrarProductos(ordenarProductos(resultadosBuscadorActuales, ordenActual), "productosBusqueda");
  }

  // Se llama al tocar una etiqueta/hashtag (ej. desde el detalle de una
  // publicación): cierra el detalle, va a "Buscador y categorías" y
  // muestra todas las publicaciones que tengan ese mismo hashtag.
  function buscarPorEtiqueta(etiqueta) {
      if (typeof cerrarProducto === "function") {
          cerrarProducto();
      }

      const etiquetaNormalizada = "#" + String(etiqueta).replace(/^#+/, "").toLowerCase();

      registrarBusquedaNivan(etiquetaNormalizada);

      irAPagina("paginaBuscador");

      // Al buscar por hashtag no queda ninguna categoría tildada: se
      // activa "Todo" y se filtra por el hashtag en el campo de texto.
      document.querySelectorAll(".categoriaBtn").forEach(function(btn) {
          btn.classList.remove("activo");
      });
      const botonTodo = document.querySelector(".categoriaBtn");
      if (botonTodo) botonTodo.classList.add("activo");

      const buscador = document.getElementById("buscador");
      if (buscador) buscador.value = etiquetaNormalizada;

      resultadosBuscadorActuales = productos.filter(function(producto) {
          const etiquetasProducto = Array.isArray(producto.etiquetas)
              ? producto.etiquetas.map(function(e) { return e.toLowerCase(); })
              : [];
          return etiquetasProducto.includes(etiquetaNormalizada);
      });

      mostrarProductos(ordenarProductos(resultadosBuscadorActuales, ordenActual), "productosBusqueda");
  }

  
