import type { LegalDocuments } from "@/lib/i18n/legal/types";

export const legalEn: LegalDocuments = {
  privacy: {
    title: "Privacy policy",
    intro:
      "{app} reads data from your Steam account, at your request, to write it into your Notion workspace. This page explains which data is processed, where it is kept and how to delete it.",
    sections: [
      {
        title: "Who runs the service",
        blocks: [
          {
            type: "p",
            when: "contact",
            text: "This service is run by **{operator}**. For any question or request about your data: {contact}.",
          },
          {
            type: "p",
            when: "no-contact",
            text: "This service is run by **{operator}**. For any question about your data, use the contact details of the operator or the public repository of the project.",
          },
        ],
      },
      {
        title: "Data processed",
        blocks: [
          {
            type: "ul",
            items: [
              "**When you sign in with Steam**: your SteamID64, your profile name, your avatar and the address of your profile page. No password is requested: the sign-in goes through the Steam OpenID service.",
              "**At your request** (synchronisation button or /steam command): your library and playtime, achievements, badges, friends list, groups, wishlist, inventory, Workshop items and game statistics. This data is read for the connected account only, with the Steam Web API and the public pages of the Steam Community, according to the sections you have enabled.",
              "**When you connect Notion**: an access token issued by Notion, the name of your workspace and the identifiers of the pages and databases created. The application only accesses the pages you have authorised.",
              "**Technical logs**: synchronisation steps, counters and errors, without any access token or sign-in data. Only the last four digits of your SteamID appear in them.",
            ],
          },
          {
            type: "p",
            text: "The Steam data read for a synchronisation is written to your Notion workspace. The application does not keep it after the synchronisation, apart from a memory cache of a few minutes that speeds up commands.",
          },
        ],
      },
      {
        title: "What is kept, and where",
        blocks: [
          {
            type: "ul",
            items: [
              "**Encrypted session cookie** (7 days, not readable by the scripts of the page): SteamID, public profile, Notion token, identifiers of the pages created and synchronisation preferences.",
              "**Language cookie** (`ssn-lang`, 1 year): the interface language you picked. It holds no personal data and is not used to track you.",
              "**Automatic command execution** (optional, off by default): Notion token, SteamID and identifier of the commands database, encrypted (AES-256-GCM) on the server. This copy is deleted when you turn the option off or disconnect Notion.",
              "**Automatic daily synchronisation** (optional, off by default): Notion token (encrypted with AES-256-GCM), SteamID, public profile, synchronisation preferences, identifiers of the pages created in Notion, and the result of the last run (date, success or error). This copy is deleted when you turn the option off or disconnect Notion.",
              "**Public data cache** (game metadata, prices, images): temporary files on the server, without personal data.",
            ],
          },
          { type: "p", when: "region", text: "The server data is hosted in the following region: {region}." },
        ],
      },
      {
        title: "Data sharing",
        blocks: [
          {
            type: "p",
            text: "Your data is neither sold nor used for advertising or tracking. It is exchanged only with Steam (Valve Corporation) to read it, with Notion to write it into your workspace, and with the host of the service for it to run.",
          },
        ],
      },
      {
        title: "Controlling and deleting your data",
        blocks: [
          {
            type: "ul",
            items: [
              "**Disconnect Notion** (dashboard): the token is revoked with Notion and the encrypted copies on the server (automatic command execution, daily synchronisation) are deleted.",
              "**Sign out**: the session cookie is destroyed. You can also remove the integration from the connection settings of Notion.",
              "**Pages created in Notion**: they belong to you and stay in your workspace until you delete them.",
              "You can ask for access to, correction or erasure of the data kept by writing to the operator.",
            ],
          },
        ],
      },
      {
        title: "Security",
        blocks: [
          {
            type: "p",
            text: "Exchanges use HTTPS in production. The Steam API key and the secrets of the application stay on the server side. Session cookies are encrypted, not accessible to scripts and limited to same-site requests. Personal commands only read the connected account.",
          },
        ],
      },
      {
        title: "Changes",
        blocks: [{ type: "p", text: "This policy may change with the service; the version published on this page prevails." }],
      },
    ],
  },

  terms: {
    title: "Terms of use",
    intro: "By using {app}, you accept the terms below. The service is run by {operator}.",
    sections: [
      {
        title: "The service",
        blocks: [
          {
            type: "p",
            text: "{app} synchronises data from your Steam account to your Notion workspace and lets you insert Steam information there with /steam commands. It is provided free of charge, as is, with no guarantee of availability or accuracy.",
          },
        ],
      },
      {
        title: "Your account and your use",
        blocks: [
          {
            type: "ul",
            items: [
              "You must be the holder of the Steam account and of the Notion workspace you connect.",
              "You comply with the terms of Steam (Steam Subscriber Agreement and Steam Web API Terms of Use) and those of Notion.",
              "Use is personal. Any attempt to bypass the limits of the service or to overload Steam or Notion is forbidden.",
              "Data is read only for the connected account, at your request.",
            ],
          },
        ],
      },
      {
        title: "Steam data",
        blocks: [
          {
            type: "p",
            text: "Steam data is provided by Valve Corporation. It may be incomplete, late or unavailable (private profile, rate limits, service under maintenance). The prices and market values shown are indicative.",
          },
        ],
      },
      {
        title: "Trademarks and non-affiliation",
        blocks: [
          {
            type: "p",
            text: "Steam and the Steam logo are trademarks of Valve Corporation. Notion is a trademark of Notion Labs, Inc. {app} is an independent project: it is not affiliated with, endorsed by or sponsored by Valve or Notion.",
          },
        ],
      },
      {
        title: "Liability",
        blocks: [
          {
            type: "p",
            text: "The application only writes to the Notion pages you authorise and may update the pages it created. Keep a copy of your important content. Within the limits allowed by law, the operator is not liable for loss or alteration of data, or for interruptions of the service.",
          },
        ],
      },
      {
        title: "End of access",
        blocks: [
          {
            type: "p",
            text: "You can stop using the service at any time by disconnecting Notion and then your Steam account. The operator may suspend access in case of abuse or to protect the service.",
          },
        ],
      },
      {
        title: "Contact",
        blocks: [
          {
            type: "p",
            when: "contact",
            text: "For any question: {contact}. The processing of personal data is described in the [privacy policy](/privacy).",
          },
          {
            type: "p",
            when: "no-contact",
            text: "For any question, use the contact details of the operator or the public repository of the project. The processing of personal data is described in the [privacy policy](/privacy).",
          },
        ],
      },
    ],
  },
};
