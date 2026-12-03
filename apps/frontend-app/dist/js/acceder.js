let volver = document.getElementById("volver");

let irlogin = document.getElementById("irlogin");

volver.addEventListener("click", function(){
    window.location.href = "./index.html";
});



irlogin.addEventListener("click", function(){
    window.scrollTo({
        top:2000,
        behavior: "smooth"
    });
});
