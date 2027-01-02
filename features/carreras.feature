# language: es
Característica: Buscar y Revisar Carreras (UC08)
  Como estudiante
  Quiero buscar carreras por nombre y revisar su ficha
  Para conocer sus requisitos antes de decidir

  Antecedentes:
    Dado que el estudiante tiene sesión iniciada

  Escenario: Buscar por nombre sin distinguir mayúsculas
    Cuando busca carreras con el término "INGE"
    Entonces el sistema responde con un código 200
    Y el listado incluye "Ingeniería Civil Informática" e "Ingeniería Comercial"
    Y el listado no incluye "Medicina"

  Escenario: Una búsqueda sin coincidencias entrega un listado vacío
    Cuando busca carreras con el término "astronáutica"
    Entonces el sistema responde con un código 200
    Y el listado de carreras está vacío

  Escenario: Revisar la ficha de una carrera
    Cuando revisa la ficha de "Medicina"
    Entonces el sistema responde con un código 200
    Y la ficha incluye la universidad, el área y las ponderaciones

  Escenario: La carrera solicitada no existe
    Cuando revisa la ficha de una carrera inexistente
    Entonces el sistema responde con un código 404
    Y el mensaje de error es "Carrera no encontrada"
