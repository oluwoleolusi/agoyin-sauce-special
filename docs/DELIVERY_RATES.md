# Delivery rates

**Status: approved by the owner (2026-11-29). Live in the rate table.**

Everything in this document is approved. The only remaining delivery-related items are operational: switching on Abuja Pay on Delivery when stock is held there, and, later, any interstate doorstep fees. Both are listed at the end.

## Lagos, Mowe and Redemption Camp

- Flat ₦5,000, doorstep, usually 24–48 hours, at any weight.
- No surcharges, quotes or area exceptions within Lagos.
- Pay on Delivery for guests and registered customers.
- Mowe and Redemption Camp (Ogun State) use the Lagos arrangement, POD included.

## Interstate waybill fees

Waybill to the customer's chosen terminal, usually 3–5 working days. The fee depends on the destination's category and the order's **estimated shipment weight**.

| Estimated shipment weight     |     Standard |       Longer |      Longest |
| ----------------------------- | -----------: | -----------: | -----------: |
| 0 kg up to and including 2 kg |       ₦4,000 |       ₦5,000 |       ₦8,000 |
| Above 2 kg, up to 5 kg        |       ₦5,000 |       ₦6,000 |      ₦10,000 |
| Above 5 kg, up to 8 kg        |       ₦7,000 |       ₦8,000 |      ₦12,000 |
| Above 8 kg                    | Manual quote | Manual quote | Manual quote |

- **Band edges:** bands are continuous and include their upper limit. For example, 2.0 kg is in the first band and 2.001 kg is in the second.
- **Above 8 kg** (the waybill service's maximum weight), there is no automatic fee and no online checkout. The customer is asked to request a delivery quote.
- **Editable:** fees, band limits and the 8 kg maximum can all be changed in Admin → Delivery. Changes keep a history.

## Abuja (FCT)

- **Pricing:** Abuja is in the **Standard** category and pays exactly the Standard fees. There is no separate Abuja pricing category.
- **Operations:** Abuja has its own controls, which never change its fees:
  - **Pay on Delivery:** a per-state switch, off until enough stock is physically held in Abuja. It does not affect any other state.
  - **Delivery methods:** waybill is active. Doorstep delivery can be switched on for the FCT alone with a method override, once a Standard doorstep fee is set.

## Estimated shipment weight

Calculated from stated product weights. Packaging is ignored.

| Item                         | Estimated weight                 |
| ---------------------------- | -------------------------------- |
| Ewa Agoyin Sauce 800g        | 0.8 kg                           |
| Beans 3kg                    | 3 kg                             |
| Kitchen Power                | 1 kg per litre (4 L = 4 kg)      |
| Spicy Ewa Agoyin Oil 1 Litre | 1 kg per litre (owner-approved)  |
| Taste of Home Bundle         | 1.8 kg (800g sauce + 1 L oil)    |
| 10-Minute Survival Bundle    | 3.8 kg (800g sauce + 3 kg beans) |
| Complete Ewa Agoyin Bundle   | 4.8 kg (sauce + beans + oil)     |
| 3-jar bundle                 | 2.4 kg                           |

Examples:

| Order                    | Weight | Band         |
| ------------------------ | -----: | ------------ |
| One Taste of Home        | 1.8 kg | first        |
| One Complete             | 4.8 kg | second       |
| Complete + Taste of Home | 6.6 kg | third        |
| 8 L of Kitchen Power     | 8.0 kg | third        |
| Two Complete bundles     | 9.6 kg | manual quote |

## State classification (approved)

Every state is assigned to a category by approximate road distance from Lagos to the state capital. Abuja is the exception: it is in Standard by owner decision.

| State       | Capital       | ≈ road km | Category   |
| ----------- | ------------- | --------: | ---------- |
| Lagos       | Ikeja         |         0 | Lagos      |
| Ogun        | Abeokuta      |        80 | Standard ¹ |
| Oyo         | Ibadan        |       130 | Standard   |
| Osun        | Osogbo        |       230 | Standard   |
| Kwara       | Ilorin        |       300 | Standard   |
| Ondo        | Akure         |       310 | Standard   |
| Edo         | Benin City    |       320 | Standard   |
| Ekiti       | Ado-Ekiti     |       340 | Standard   |
| Delta       | Asaba         |       460 | Longer     |
| Anambra     | Awka          |       490 | Longer     |
| Kogi        | Lokoja        |       540 | Longer     |
| Enugu       | Enugu         |       560 | Longer     |
| Imo         | Owerri        |       560 | Longer     |
| Bayelsa     | Yenagoa       |       570 | Longer     |
| Abia        | Umuahia       |       610 | Longer     |
| Rivers      | Port Harcourt |       610 | Longer     |
| Ebonyi      | Abakaliki     |       640 | Longer     |
| Niger       | Minna         |       650 | Longer     |
| Akwa Ibom   | Uyo           |       690 | Longer     |
| FCT         | Abuja         |       760 | Standard ² |
| Cross River | Calabar       |       800 | Longer     |
| Benue       | Makurdi       |       830 | Longer     |
| Kaduna      | Kaduna        |       850 | Longer     |
| Nasarawa    | Lafia         |       850 | Longer     |
| Plateau     | Jos           |     1,000 | Longest    |
| Kebbi       | Birnin Kebbi  |     1,000 | Longest    |
| Zamfara     | Gusau         |     1,050 | Longest    |
| Kano        | Kano          |     1,050 | Longest    |
| Katsina     | Katsina       |     1,100 | Longest    |
| Sokoto      | Sokoto        |     1,100 | Longest    |
| Bauchi      | Bauchi        |     1,130 | Longest    |
| Jigawa      | Dutse         |     1,150 | Longest    |
| Taraba      | Jalingo       |     1,200 | Longest    |
| Gombe       | Gombe         |     1,280 | Longest    |
| Yobe        | Damaturu      |     1,350 | Longest    |
| Adamawa     | Yola          |     1,400 | Longest    |
| Borno       | Maiduguri     |     1,480 | Longest    |

¹ Except Mowe and Redemption Camp, which use the Lagos arrangement.
² Owner decision: Abuja is priced as Standard. Its POD and delivery methods are configured separately.

The distances are approximate figures compiled from general knowledge of the main highway routes; they were not measured with a routing service. They are stored only as reference (the "≈ km" column in admin) and never calculate a fee. The approved categories, not the distances, set the price.

## Changing delivery settings (no code changes)

Use Admin → Delivery:

- **Change a fee or band limit:** in the category's waybill panel, use "Set band fee" and give a reason. The previous fee is kept on record.
- **Change the 8 kg limit:** use "Maximum weight priced online".
- **Move a state to another category:** use the states table.
- **Abuja Pay on Delivery:** in the states table, set the FCT's "Pay on Delivery" to On when enough stock is held in Abuja. The fee does not change.
- **Abuja doorstep delivery:** first set a fee in the Standard category's doorstep panel, then add a method override for FCT → doorstep → on. Other Standard states are unaffected.
- **A product's shipping weight:** Admin → Products.

## Operational items (not pending decisions)

- **Abuja Pay on Delivery:** off until stock is held in Abuja.
- **Interstate doorstep delivery:** switched off. No doorstep fees are set outside Lagos.
