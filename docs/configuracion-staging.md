# Guía histórica de staging (descartado por D-124)

> **No ejecutar estos pasos.** KIN-034 está cerrada y D-124 define que el piloto opera solo con `kintumed-prod` y
> la base local en Docker. No hay un proyecto `kintumed-staging` activo ni se autoriza crear uno con esta guía.

Esta página reemplaza el procedimiento operativo que se redactó antes de D-124. Sus instrucciones de Vercel, Supabase,
ZAP, k6, semillas y cookies quedaron obsoletas y se retiraron para evitar que se usen como autorización de un entorno.
Los Preview de PR tampoco son staging ni tienen una base aislada verificada.

La topología actual está en [configuración de entornos](configuracion-entornos.md) y el despliegue vigente en
[despliegue](despliegue.md). Reactivar un entorno remoto requiere una nueva decisión escrita, un destino aislado
aprobado por las personas responsables y procedimientos actualizados antes de ejecutar cargas o pruebas remotas.
