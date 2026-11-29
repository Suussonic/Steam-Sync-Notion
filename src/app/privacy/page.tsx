import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/layout/LegalPage";
import { APP_NAME, CONTACT_EMAIL, DATA_REGION, OPERATOR_NAME } from "@/lib/config/app";

export const metadata: Metadata = { title: "Politique de confidentialité" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      intro={`${APP_NAME} lit des données de ton compte Steam, à ta demande, pour les écrire dans ton espace Notion. Cette page explique quelles données sont traitées, où elles sont conservées et comment les supprimer.`}
    >
      <LegalSection title="Responsable du service">
        <p>
          Ce service est exploité par <strong>{OPERATOR_NAME}</strong>.{" "}
          {CONTACT_EMAIL ? (
            <>
              Pour toute question ou demande relative à tes données : <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </>
          ) : (
            "Pour toute question relative à tes données, utilise les coordonnées de l'exploitant ou le dépôt public du projet."
          )}
        </p>
      </LegalSection>

      <LegalSection title="Données traitées">
        <ul>
          <li>
            <strong>À la connexion Steam</strong> : ton identifiant SteamID64, le nom de ton profil, ton avatar et l&apos;adresse de ta
            page de profil. Aucun mot de passe n&apos;est demandé : la connexion passe par le service OpenID de Steam.
          </li>
          <li>
            <strong>À ta demande</strong> (bouton de synchronisation ou commande /steam) : ta bibliothèque et ton temps de jeu, tes
            succès, tes badges, ta liste d&apos;amis, tes groupes, ta liste de souhaits, ton inventaire, tes éléments du Workshop et
            tes statistiques de jeu. Ces données sont lues pour le seul compte connecté, avec l&apos;API Web Steam et les pages
            publiques de la Communauté Steam, selon les sections que tu as activées.
          </li>
          <li>
            <strong>À la connexion Notion</strong> : un jeton d&apos;accès délivré par Notion, le nom de ton espace de travail et les
            identifiants des pages et bases de données créées. L&apos;application n&apos;accède qu&apos;aux pages que tu as autorisées.
          </li>
          <li>
            <strong>Journaux techniques</strong> : étapes de synchronisation, compteurs et erreurs, sans jeton d&apos;accès ni donnée de
            connexion. Seuls les quatre derniers chiffres de ton SteamID y figurent.
          </li>
        </ul>
        <p>
          Les données Steam lues pour une synchronisation sont écrites dans ton espace Notion. L&apos;application ne les conserve pas
          après la synchronisation, hormis un cache mémoire de quelques minutes pour accélérer les commandes.
        </p>
      </LegalSection>

      <LegalSection title="Ce qui est conservé, et où">
        <ul>
          <li>
            <strong>Cookie de session chiffré</strong> (7 jours, non lisible par les scripts de la page) : SteamID, profil public, jeton
            Notion, identifiants des pages créées et préférences de synchronisation.
          </li>
          <li>
            <strong>Exécution automatique des commandes</strong> (optionnelle, désactivée par défaut) : jeton Notion, SteamID et
            identifiant de la base de commandes, chiffrés (AES-256-GCM) sur le serveur. Cette copie est supprimée quand tu désactives
            l&apos;option ou que tu déconnectes Notion.
          </li>
          <li>
            <strong>Cache de données publiques</strong> (métadonnées de jeux, prix, images) : fichiers temporaires du serveur, sans donnée
            personnelle.
          </li>
        </ul>
        {DATA_REGION && <p>Les données du serveur sont hébergées dans la région suivante : {DATA_REGION}.</p>}
      </LegalSection>

      <LegalSection title="Partage des données">
        <p>
          Tes données ne sont ni vendues, ni utilisées pour de la publicité ou du suivi. Elles sont échangées uniquement avec Steam
          (Valve Corporation) pour les lire, avec Notion pour les écrire dans ton espace, et avec l&apos;hébergeur du service pour son
          fonctionnement.
        </p>
      </LegalSection>

      <LegalSection title="Contrôler et supprimer tes données">
        <ul>
          <li>
            <strong>Déconnecter Notion</strong> (tableau de bord) : le jeton est révoqué auprès de Notion et la copie chiffrée du serveur
            est supprimée.
          </li>
          <li>
            <strong>Déconnexion</strong> : le cookie de session est détruit. Tu peux aussi retirer l&apos;intégration depuis les paramètres
            de connexions de Notion.
          </li>
          <li>
            <strong>Pages créées dans Notion</strong> : elles t&apos;appartiennent et restent dans ton espace tant que tu ne les supprimes
            pas.
          </li>
          <li>
            Tu peux demander l&apos;accès, la rectification ou l&apos;effacement des données conservées en écrivant à l&apos;exploitant.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Sécurité">
        <p>
          Les échanges se font en HTTPS en production. La clé de l&apos;API Steam et les secrets de l&apos;application restent côté serveur.
          Les cookies sont chiffrés, inaccessibles aux scripts et limités aux requêtes du même site. Les commandes personnelles ne lisent
          que le compte connecté.
        </p>
      </LegalSection>

      <LegalSection title="Modifications">
        <p>Cette politique peut évoluer avec le service ; la version publiée sur cette page fait foi.</p>
      </LegalSection>
    </LegalPage>
  );
}
