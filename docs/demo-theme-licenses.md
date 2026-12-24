# Theme license demo

Use an isolated browser profile. These fixtures contain no vendor service and cannot activate a paid license.

1. Download `/demo/license-demo.zip`, `/demo/license-other.zip` and `/demo/plugin/license-demo.zip` from the preview site. Upload all three with Add theme ZIPs.
2. Select license demo. Press its key-plus Add key button. Create a test vault password of at least 12 characters and save `FAKE-THEME-ONE`.
3. Press Replace key and save `FAKE-THEME-TWO`. That entry changes; other named keys stay saved. In Licenses, add a second named key for the same theme, then press Replace key again and choose which entry to change. The same-slug plugin and the other theme still offer Add key.
4. Open Copy key in Licenses; enter it in WordPress. The saved row says `(Theme)`. Copy uses the existing vault session; Lock requires the password again. Delete asks for confirmation. Delete both theme keys to restore Add key. Duplicate names show the saved date, time and entry number in both the chooser and Licenses. Unlock before choosing an entry.
5. Open Add key, type a fake value, then select the other theme. The form closes. Open the other theme's form: the field is empty.
6. Export a recipe and inspect browser localStorage and the license database. No fake key belongs in recipe JSON, draft/history, URL or plaintext vault records.

The launcher saves and retrieves the key only. Activate through the vendor's WordPress screen when using a real paid theme. Do not send the synthetic keys to a vendor. The launcher does not add theme credentials to a snapshot; manually entered WordPress credentials follow the vendor's storage behavior.

Keep Replace key open while unlocking through Licenses: the chooser appears without another password. Duplicate choices begin with different numbers at 320px. Lock closes a replacement; Reset and creation of a new vault never restore its old choices.
