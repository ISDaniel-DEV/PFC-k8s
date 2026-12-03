document.addEventListener('DOMContentLoaded', async () => {
    const publicationsContainer = document.getElementById('s1');

    if (!publicationsContainer) {
        console.error('Error: Contenedor de publicaciones (div#s1) no encontrado.');
        return;
    }

    // Limpiar contenido hardcodeado o placeholders si es necesario
    publicationsContainer.innerHTML = ''; 

    try {
        const response = await fetch(appUrls.node('publicaciones'));
        if (!response.ok) {
            throw new Error(`Error al obtener publicaciones: ${response.status} ${response.statusText}`);
        }
        const publications = await response.json();

        if (publications.length === 0) {
            publicationsContainer.innerHTML = '<p>No hay publicaciones disponibles en este momento.</p>';
            return;
        }

        for (const publication of publications) {
            publicationsContainer.append(renderPublicationCard(publication));
        }

    } catch (error) {
        console.error('Error al cargar las publicaciones:', error);
        publicationsContainer.innerHTML = '<p>Error al cargar las publicaciones. Intente de nuevo más tarde.</p>';
    }
});
