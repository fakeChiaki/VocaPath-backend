# language: es
Característica: Realizar Test Vocacional (UC04)
  Como estudiante
  Quiero responder un test de intereses
  Para descubrir qué áreas y carreras se ajustan a mi perfil

  Antecedentes:
    Dado que el estudiante tiene sesión iniciada

  Escenario: Las preguntas no revelan el área de cada opción
    Cuando solicita las preguntas del test vocacional
    Entonces el sistema responde con un código 200
    Y se entregan 5 preguntas
    Y ninguna opción revela su área

  Escenario: El resultado recomienda carreras del área con mayor afinidad
    Cuando responde el test eligiendo 4 opciones de "ingenieria" y 1 de "salud"
    Entonces el sistema responde con un código 201
    Y las áreas principales son "ingenieria"
    Y todas las carreras recomendadas pertenecen a las áreas principales

  Escenario: Un empate recomienda carreras de todas las áreas empatadas
    Cuando responde el test eligiendo 2 opciones de "ingenieria", 2 de "salud" y 1 de "derecho"
    Entonces el sistema responde con un código 201
    Y las áreas principales son "ingenieria, salud"
    Y todas las carreras recomendadas pertenecen a las áreas principales

  Escenario: Se rechaza un test incompleto
    Cuando envía respuestas solo para 4 preguntas
    Entonces el sistema responde con un código 400
    Y el mensaje de error es "Las respuestas no coinciden con el banco de preguntas del test vocacional"

  Escenario: Se rechaza una opción que no corresponde a la pregunta
    Cuando responde una pregunta con una opción de otra pregunta
    Entonces el sistema responde con un código 400
    Y el mensaje de error es "Una de las opciones no corresponde a la pregunta indicada"

  Escenario: Cada intento se agrega al historial
    Dado que el estudiante ya completó el test vocacional
    Cuando vuelve a completar el test vocacional
    Entonces su historial contiene 2 intentos, del más reciente al más antiguo
