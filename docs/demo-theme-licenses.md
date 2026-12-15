# Theme license demo

Use an isolated browser profile. These fixtures contain no vendor service and cannot activate a paid license.

1. Download `/demo/license-demo.zip`, `/demo/license-other.zip` and `/demo/license-demo-plugin.zip` from the preview site. Upload all three with Add theme ZIPs.
2. Select License Demo Theme. Press its key-plus Add key button. Create a test vault password of at least 12 characters and save `FAKE-THEME-ONE`.
3. Press Replace key and save `FAKE-THEME-TWO`. Only one license remains for this theme. The same-slug plugin and the other theme still offer Add key.
4. Open Copy key in Licenses; enter it in WordPress. The saved row says `(Theme)`. Copy uses the existing vault session; Lock requires the password again. Delete asks for confirmation and restores Add key.
5. Open Add key, type a fake value, then select the other theme. The form closes. Open the other theme's form: the field is empty.
6. Export a recipe and inspect browser localStorage and the license database. No fake key belongs in recipe JSON, draft/history, URL or plaintext vault records.

The launcher saves and retrieves the key only. Activate through the vendor's WordPress screen when using a real paid theme. Do not send the synthetic keys to a vendor. The launcher does not add theme credentials to a snapshot; manually entered WordPress credentials follow the vendor's storage behavior.
