import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/layout/LegalPage";
import { APP_NAME, CONTACT_EMAIL, OPERATOR_NAME } from "@/lib/config/app";

export const metadata: Metadata = { title: "Conditions d'utilisation" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Conditions d'utilisation"
      intro={`En utilisant ${APP_NAME}, tu acceptes les conditions ci-dessous. Le service est exploité par ${OPERATOR_NAME}.`}
    >
      <LegalSection title="Le service">
        <p>
          {APP_NAME} synchronise des données de ton compte Steam vers ton espace Notion et permet d&apos;y insérer des informations Steam
          avec des commandes /steam. Il est fourni gratuitement, tel quel, sans garantie de disponibilité ni d&apos;exactitude.
        </p>
      </LegalSection>

      <LegalSection title="Ton compte et ton usage">
        <ul>
          <li>Tu dois être le titulaire du compte Steam et de l&apos;espace Notion que tu connectes.</li>
          <li>
            Tu respectes les conditions de Steam (accord de souscription Steam et conditions d&apos;utilisation de l&apos;API Web Steam) et
            celles de Notion.
          </li>
          <li>L&apos;usage est personnel. Toute tentative de contourner les limites du service ou de surcharger Steam ou Notion est interdite.</li>
          <li>Les données sont lues uniquement pour le compte connecté, à ta demande.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Données Steam">
        <p>
          Les données Steam sont fournies par Valve Corporation. Elles peuvent être incomplètes, en retard ou indisponibles (profil privé,
          limites de débit, service en maintenance). Les prix et cotes affichés sont indicatifs.
        </p>
      </LegalSection>

      <LegalSection title="Marques et non-affiliation">
        <p>
          Steam et le logo Steam sont des marques de Valve Corporation. Notion est une marque de Notion Labs, Inc. {APP_NAME} est un
          projet indépendant : il n&apos;est ni affilié, ni approuvé, ni sponsorisé par Valve ou par Notion.
        </p>
      </LegalSection>

      <LegalSection title="Responsabilité">
        <p>
          L&apos;application écrit uniquement dans les pages Notion que tu autorises et peut mettre à jour les pages qu&apos;elle a créées.
          Fais une copie de tes contenus importants. Dans les limites permises par la loi, l&apos;exploitant n&apos;est pas responsable des
          pertes ou altérations de données, ni des interruptions du service.
        </p>
      </LegalSection>

      <LegalSection title="Fin de l'accès">
        <p>
          Tu peux arrêter d&apos;utiliser le service à tout moment en déconnectant Notion puis ton compte Steam. L&apos;exploitant peut
          suspendre l&apos;accès en cas d&apos;abus ou pour préserver le service.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          {CONTACT_EMAIL ? (
            <>
              Pour toute question : <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </>
          ) : (
            "Pour toute question, utilise les coordonnées de l'exploitant ou le dépôt public du projet."
          )}{" "}
          Le traitement des données personnelles est décrit dans la <a href="/privacy">politique de confidentialité</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
