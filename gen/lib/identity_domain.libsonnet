local validation = import 'validation.libsonnet';
local collections = import 'collections.libsonnet';
local default_name = 'id_lz_common';
local allowed_name_chars = std.stringChars('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-');

{
  default_name:: default_name,

  normalize(domains)::
    local path = 'config.identity_domains';
    local valid_domains = validation.allowed_keys(validation.object(domains, path), path, ['common']);
    local common_path = path + '.common';
    local common = validation.allowed_keys(validation.object(std.get(valid_domains, 'common', {}), common_path), common_path, ['display_name']);
    local name = std.get(common, 'display_name', default_name);
    local name_path = common_path + '.display_name';
    assert std.type(name) == 'string' : name_path + ' must be a string';
    assert std.length(name) >= 1 && std.length(name) <= 100 : name_path + ' must contain between 1 and 100 characters';
    assert std.all([std.member(allowed_name_chars, char) for char in std.stringChars(name)]) :
      name_path + ' may contain only letters, numbers, hyphens, periods, and underscores';
    { common: { display_name: name } },

  common_name(config):: if std.get(config, 'identity_domain', null) != null then 'Default' else self.normalize(std.get(config, 'identity_domains', {})).common.display_name,

  group(domain, name):: "'" + domain + "'/'" + name + "'",
  normalize_existing(value, realm)::
    if value == null then null
    else
      local domain = validation.allowed_keys(
        validation.object(value, 'config.identity_domain'),
        'config.identity_domain',
        ['mode', 'id']
      );
      assert validation.required(domain, 'mode', 'config.identity_domain.mode') == 'existing_default' :
             'config.identity_domain.mode must be existing_default';
      local id = validation.required(domain, 'id', 'config.identity_domain.id');
      assert std.type(id) == 'string' && id != '' :
             'config.identity_domain.id must be a non-empty domain OCID';
      local parts = std.split(id, '.');
      assert std.length(parts) == 5 && parts[0] == 'ocid1' && parts[1] == 'domain' &&
             parts[4] != '' && collections.all([
               std.member('abcdefghijklmnopqrstuvwxyz0123456789.-', char)
               for char in std.stringChars(id)
             ]) : 'config.identity_domain.id must be a domain OCID';
      assert parts[2] == realm :
             'config.identity_domain.id must belong to config.realm';
      { mode: 'existing_default', id: id },

  from_config(config)::
    local existing = std.objectHas(config, 'identity_domain') && config.identity_domain != null;
    local display_name = self.common_name(config);
    {
      existing: existing,
      id: if existing then config.identity_domain.id else 'COMMON-DOMAIN',
      display_name: display_name,
    },

  from_params(params)::
    if std.objectHas(params, 'scope_config') && std.objectHas(params.scope_config, 'identity_domain') then
      params.scope_config.identity_domain
    else self.from_config(std.get(params, 'config', {})),
}
