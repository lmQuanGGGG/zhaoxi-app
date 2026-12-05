import {authenticatedSession} from "@/lib/auth-request";
import {failure,publicCacheHeaders,success} from "@/lib/core/api-response";
import {customerSupportSettingsService,SupportSettingsError} from "@/lib/services/customer-support-settings-service";
import {publicGroupLinks} from "@/lib/services/support-group-links";
export const dynamic="force-dynamic";
// Public (no sign-in): group links are reduced to the enabled ones, in order.
export async function GET(){try{const row=await customerSupportSettingsService.get();return success({...row,groupLinks:publicGroupLinks(row.groupLinks)},{headers:publicCacheHeaders(60)})}catch(error){console.error(error);return failure("Unable to load support configuration.",500,undefined,"SUPPORT_CONFIG_LOAD_FAILED")}}
export async function PATCH(r:Request){const s=await authenticatedSession(r);if(!s||s.role!=="admin")return failure("Admin required.",403,undefined,"ADMIN_REQUIRED");try{return success(await customerSupportSettingsService.update(await r.json().catch(()=>({})),s.userId))}catch(error){if(error instanceof SupportSettingsError)return failure("Invalid support configuration.",422,undefined,error.message);console.error(error);return failure("Unable to update support configuration.",500,undefined,"SUPPORT_CONFIG_UPDATE_FAILED")}}
