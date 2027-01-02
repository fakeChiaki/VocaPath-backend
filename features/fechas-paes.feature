# language: es
Característica: Consultar Fechas PAES (UC07)
  Como estudiante
  Quiero consultar el calendario del proceso de admisión
  Para no perder los plazos de la PAES

  Escenario: Las fechas se entregan en orden cronológico
    Dado que el estudiante tiene sesión iniciada
    Y hay fechas PAES publicadas
    Cuando consulta las fechas PAES
    Entonces el sistema responde con un código 200
    Y las fechas vienen ordenadas por fecha de inicio

  Esquema del escenario: El estado se calcula según el día de la consulta
    Dado que el estudiante tiene sesión iniciada
    Y existe una fecha PAES que <situacion>
    Cuando consulta las fechas PAES
    Entonces el estado de esa fecha es "<estado>"

    Ejemplos:
      | situacion          | estado     |
      | terminó ayer       | Finalizado |
      | comienza en 10 días | Próximo    |
      | comienza en 90 días | Programado |

  Escenario: Sin fechas publicadas se entrega un listado vacío
    Dado que el estudiante tiene sesión iniciada
    Y no hay fechas PAES publicadas
    Cuando consulta las fechas PAES
    Entonces el sistema responde con un código 200
    Y el listado de fechas está vacío

  Escenario: Consultar las fechas exige una sesión
    Cuando un visitante sin sesión consulta las fechas PAES
    Entonces el sistema responde con un código 401
