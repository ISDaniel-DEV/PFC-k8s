let logeado = localStorage.getItem("logeado");
let logout = document.getElementById("logout");

if (logeado) {
   logout.textContent = "Cerrar sesión";
   logout.addEventListener('click', async function () {
      try {
         await endAccountSession();
      } catch {
         window.alert('No se pudo cerrar la sesión. Inténtalo de nuevo.');
      }
   })
}

if (!logeado) {
   logout.textContent = "Iniciar sesión";
   logout.addEventListener('click', function () {
      window.location.href = "./login";
   })
}

if (logeado) {
   desplegable.classList.add("nav2");
   desplegable.classList.remove("nav1");

   let link = "./perfil";
   desplegable.addEventListener("click", function () {
      window.location.href = link;
   })
}

