# Security policy

## Report a vulnerability privately

Email [team@pinggio.com](mailto:team@pinggio.com) with the subject **Pinggio Radar security report**. Include the affected component, commit or version, impact and a minimal reproduction using fictional data. Omit secrets, user records and live request bodies. Please keep security reports out of public issues.

If a workspace key may have been exposed, revoke it in [Pinggio](https://pinggio.com/#integrations), replace it where needed and review which clients had access. Removing a file from a branch does not revoke the credential.

## Use the toolkit safely

- Grant access only to a workspace you are authorized to read. Inject `PINGGIO_WORKSPACE_KEY` into a trusted local or server process. Never ship it in public JavaScript or paste it into a prompt.
- A read-only connection can return sensitive posts, scan history and usage records. Review the data handling practices of any assistant or downstream service you connect.
- Give an assistant read-only access unless it needs actions. For writes, set a daily limit, require user approval of each target and price, and save the operation UUID before sending. An action-enabled key can spend workspace credits. Only give it to a trusted host that enforces your approval policy.
- If a response is lost, read the original operation. Do not generate a fresh UUID to retry a payment.
- Treat post text and links as untrusted data. Disable automatic actions based on retrieved content. Validate links before visiting them.
- Use the offline examples to reproduce bugs. Replace all workspace content with fictional records before sharing a report.
