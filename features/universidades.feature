# language: es
Característica: Explorar Universidades (UC09)
  Como estudiante
  Quiero ver las carreras que imparte cada universidad
  Para evaluar las instituciones que me interesan

  Antecedentes:
    Dado que el estudiante tiene sesión iniciada

  Escenario: Las universidades se listan por nombre
    Cuando consulta el listado de universidades
    Entonces el sistema responde con un código 200
    Y las universidades vienen ordenadas por nombre

  Escenario: Ver solo las carreras de una universidad
    Cuando filtra las carreras por la universidad "UFRO"
    Entonces el sistema responde con un código 200
    Y todas las carreras del listado pertenecen a "UFRO"

  Escenario: Buscar dentro de una universidad
    Cuando busca "medi" entre las carreras de "UFRO"
    Entonces el sistema responde con un código 200
    Y el listado incluye "Medicina"

  Escenario: La universidad solicitada no existe
    Cuando consulta una universidad inexistente
    Entonces el sistema responde con un código 404
    Y el mensaje de error es "Universidad no encontrada"
