<#-- Layout wrapper of every Keycloak mail. Brand comes only from child theme properties (brand.*). -->
<#macro emailLayout>
<#assign productName = (properties['brand.product.name']!'')?trim>
<#if !productName?has_content>
  <#assign productName = ((realm.displayName)!'')?trim>
</#if>
<#assign logo = (properties['brand.email.logo']!'')?trim>
<#assign hasLogo = logo?matches('https://[^ ]+|data:image/(png|jpeg|gif);base64,[A-Za-z0-9+/=]+')>
<#assign colorPrimary = (properties['brand.email.color.primary']!'')?trim>
<#if !colorPrimary?matches('#[0-9A-Fa-f]{6}')><#assign colorPrimary = '#374151'></#if>
<#assign colorPrimaryText = (properties['brand.email.color.primaryText']!'')?trim>
<#if !colorPrimaryText?matches('#[0-9A-Fa-f]{6}')><#assign colorPrimaryText = '#FFFFFF'></#if>
<#assign colorText = (properties['brand.email.color.text']!'')?trim>
<#if !colorText?matches('#[0-9A-Fa-f]{6}')><#assign colorText = '#111827'></#if>
<#assign colorBackground = (properties['brand.email.color.background']!'')?trim>
<#if !colorBackground?matches('#[0-9A-Fa-f]{6}')><#assign colorBackground = '#F3F4F6'></#if>
<#assign colorSurface = (properties['brand.email.color.surface']!'')?trim>
<#if !colorSurface?matches('#[0-9A-Fa-f]{6}')><#assign colorSurface = '#FFFFFF'></#if>
<#assign signature = (properties['brand.email.signature']!'')?trim>
<html lang="${locale.language}" dir="${(ltr)?then('ltr','rtl')}">
<body style="margin:0;padding:0;background-color:${colorBackground};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${colorBackground};padding:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:${colorSurface};border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:${colorText};">
          <#if hasLogo || productName?has_content>
          <tr>
            <td style="background-color:${colorPrimary};color:${colorPrimaryText};padding:20px 32px;font-size:20px;font-weight:bold;">
              <#if hasLogo>
                <img src="${logo}" alt="${productName}" style="max-height:48px;max-width:240px;border:0;">
              <#else>
                ${productName}
              </#if>
            </td>
          </tr>
          </#if>
          <tr>
            <td style="padding:32px;font-size:14px;line-height:22px;color:${colorText};">
              <#nested>
              <#if signature?has_content>
                <p style="margin-top:32px;">
                  <#list signature?replace('\\n', '\n')?split('\n') as line>${line?trim}<#sep><br></#list>
                </p>
              </#if>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
</#macro>
