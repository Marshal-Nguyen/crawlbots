import { withApi,currentUser } from '../../../../../lib/auth';
import { completeShopifyOAuth } from '../../../../../lib/shopify';
import { apiError } from '../../../../../lib/api-error';
export const GET=withApi(async(req)=>{try{const workspace=await completeShopifyOAuth(currentUser(),new URL(req.url).searchParams);return Response.redirect(`${new URL(process.env.APP_BASE_URL!).origin}/?workspace=${encodeURIComponent(workspace)}&tab=settings`,303);}catch{return apiError('INVALID_OAUTH_CALLBACK','Không thể xác nhận kết nối Shopify. Bắt đầu lại từ Cấu hình.',400);}},{workspace:false});
