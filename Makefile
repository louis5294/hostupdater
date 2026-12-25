include $(TOPDIR)/rules.mk

PKG_NAME:=hostupdater
PKG_VERSION:=1.2.0
PKG_RELEASE:=7

PKG_MAINTAINER:=Gxxkx <anjiejayjo@gmail.com>
PKG_LICENSE:=MIT
PKG_LICENSE_FILES:=LICENSE

include $(INCLUDE_DIR)/package.mk

define Package/hostupdater
  SECTION:=utils
  CATEGORY:=Utilities
  TITLE:=Host Updater - hosts subscription manager
  DEPENDS:=+curl +ca-bundle +luci-base
  PKGARCH:=all
endef

define Package/hostupdater/description
  A LuCI application for managing multiple hosts subscription sources.
  It merges enabled sources into /etc/hosts with configurable scheduling,
  hostname de-duplication, manual updates and backup/restore support.
endef

define Package/hostupdater/conffiles
/etc/config/hostupdater
/etc/hostupdater/sources.conf
/etc/hostupdater/manual.hosts
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
endef

define Build/Compile
endef

define Package/hostupdater/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) ./files/usr/bin/hostupdater $(1)/usr/bin/hostupdater

	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./files/etc/config/hostupdater $(1)/etc/config/hostupdater

	$(INSTALL_DIR) $(1)/etc/hostupdater
	$(INSTALL_CONF) ./files/etc/hostupdater/sources.conf $(1)/etc/hostupdater/sources.conf
	$(INSTALL_CONF) ./files/etc/hostupdater/manual.hosts $(1)/etc/hostupdater/manual.hosts

	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) ./files/etc/init.d/hostupdater $(1)/etc/init.d/hostupdater

	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./files/usr/share/rpcd/acl.d/luci-app-hostupdater.json $(1)/usr/share/rpcd/acl.d/luci-app-hostupdater.json

	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./files/usr/share/luci/menu.d/luci-hostupdater.json $(1)/usr/share/luci/menu.d/luci-hostupdater.json

	$(INSTALL_DIR) $(1)/www/luci-static/resources/view
	$(INSTALL_DATA) ./files/www/luci-static/resources/view/hostupdater.js $(1)/www/luci-static/resources/view/hostupdater.js

	$(INSTALL_DIR) $(1)/usr/share/doc/hostupdater
	$(INSTALL_DATA) ./LICENSE $(1)/usr/share/doc/hostupdater/LICENSE
endef

define Package/hostupdater/postinst
#!/bin/sh
# Host-side actions are only valid on a real target, not while assembling an image.
case "$${IPKG_INSTROOT:-}" in
	""|"/") ;;
	*) exit 0 ;;
esac

mkdir -p /etc/hostupdater/backup
# Keep an existing original backup across reinstall/upgrade.
if [ ! -f /etc/hostupdater/backup/hosts.original ] && [ -f /etc/hosts ]; then
	cp -p /etc/hosts /etc/hostupdater/backup/hosts.original
fi
chmod 755 /usr/bin/hostupdater
chmod 644 /etc/config/hostupdater /etc/hostupdater/sources.conf /etc/hostupdater/manual.hosts

/etc/init.d/hostupdater enable >/dev/null 2>&1
/etc/init.d/hostupdater start >/dev/null 2>&1

# Refresh LuCI menu/module caches and rpcd ACLs without restarting the web server.
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
[ -x /etc/init.d/rpcd ] && /etc/init.d/rpcd reload >/dev/null 2>&1
exit 0
endef

define Package/hostupdater/prerm
#!/bin/sh
case "$${IPKG_INSTROOT:-}" in
	""|"/") ;;
	*) exit 0 ;;
esac
[ "$${PKG_UPGRADE:-0}" = "1" ] && exit 0

if [ -x /etc/init.d/hostupdater ]; then
	/etc/init.d/hostupdater stop >/dev/null 2>&1
	/etc/init.d/hostupdater disable >/dev/null 2>&1
fi
exit 0
endef

define Package/hostupdater/postrm
#!/bin/sh
case "$${IPKG_INSTROOT:-}" in
	""|"/") ;;
	*) exit 0 ;;
esac
[ "$${PKG_UPGRADE:-0}" = "1" ] && exit 0

# Restore the pre-install hosts content. Writing through /etc/hosts also keeps
# working when the firmware uses a symlink to /tmp/hosts.
if [ -f /etc/hostupdater/backup/hosts.original ] && [ -f /etc/hosts ]; then
	cat /etc/hostupdater/backup/hosts.original > /etc/hosts
fi

rm -rf /etc/hostupdater /tmp/hostupdater.lock /tmp/hostupdater.*
rm -f /etc/config/hostupdater /var/log/hostupdater.log
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
[ -x /etc/init.d/rpcd ] && /etc/init.d/rpcd reload >/dev/null 2>&1
exit 0
endef

$(eval $(call BuildPackage,hostupdater))
