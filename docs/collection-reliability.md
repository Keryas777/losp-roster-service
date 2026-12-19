# Santé des collectes et reprise des publications

Les collectes restent limitées aux fenêtres UTC existantes. Une approbation sans
connexion initiale apparaît en attente. Une connexion précédemment observée et
perdue demande une intervention. Le marqueur privé de première connexion contient
uniquement une date et utilise l'empreinte déjà présente dans le registre.

Un manifeste authorized-only peut être complet pour les rosters autorisés.
Comparer total et observedMembers pour la couverture. Les dates publiques restent
les dates de capture. Un refus de partage ne déclenche aucune requête supplémentaire.

Le Cron existant réconcilie les reçus privés et les checkpoints GitHub toutes
les cinq minutes, par groupes de deux alliances. Une demande est écrite dans R2
avant le déclenchement GitHub. Les essais sont espacés de 15 à 60 minutes et
limités à huit. Un HTTP 204 confirme seulement le déclenchement. La preuve
requiert le checkpoint et la date de capture publiée correspondants. Une
incohérence de checkpoint est signalée. Les états restent sous le préfixe R2
soumis à la rétention de sept jours. Cette reprise ne contacte pas Scopely.
Les imports restent soumis aux autorisations de publication.

Pour diagnostiquer, consulter le tableau d'administration, les états privés
publication-state et les workflows GitHub concernés. Ne pas exporter de jetons,
d'identifiants ni de données individuelles. Une archive expirée ne peut plus être
reprise. Un échec définitif requiert une vérification de la cause.
